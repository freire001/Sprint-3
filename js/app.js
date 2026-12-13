/* Interface e orquestração do fluxo: voz → visão → revisão humana → texto → voz. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const CHAVE_HISTORICO = 'nutrifoto.historico';
  const MAX_SEGUNDOS = 20;

  let foto = null;       // { base64, miniatura }
  let analise = null;    // resultado normalizado, editável pelo usuário
  let registro = null;   // entrada atual do histórico
  let geracao = 0;       // descarta respostas de pedidos antigos
  let gravador = null;
  let urlAudio = null;
  let memoria = [];      // reserva caso o armazenamento do navegador falhe

  const chave = () => $('chave').value.trim();

  function mostrarErro(id, mensagem) {
    $(id).textContent = mensagem || '';
    $(id).hidden = !mensagem;
  }

  function exigirConsentimento(idErro) {
    if ($('consentimento').checked) return true;
    mostrarErro(idErro, 'Marque a confirmação de privacidade antes de enviar conteúdo à IA.');
    return false;
  }

  /* ---------- Foto ---------- */

  function desenhar(bitmap, lado, qualidade) {
    const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(bitmap.width * escala));
    tela.height = Math.max(1, Math.round(bitmap.height * escala));
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(bitmap, 0, 0, tela.width, tela.height);
    return tela.toDataURL('image/jpeg', qualidade);
  }

  $('foto').addEventListener('change', async (e) => {
    const arquivo = e.target.files[0];
    descartarResultado();
    foto = null;
    $('previa').hidden = true;
    mostrarErro('erro-visao', '');
    if (!arquivo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) {
      return mostrarErro('erro-visao', 'Formato não aceito. Use JPG, PNG ou WebP.');
    }
    if (arquivo.size > 10 * 1024 * 1024) return mostrarErro('erro-visao', 'A foto passa de 10 MB.');
    try {
      // Redesenhar no canvas reduz o tamanho e remove metadados EXIF, como a localização GPS.
      const bitmap = await createImageBitmap(arquivo);
      const reduzida = desenhar(bitmap, 1280, 0.85);
      foto = { base64: reduzida.split(',')[1], miniatura: desenhar(bitmap, 112, 0.7) };
      $('previa').src = reduzida;
      $('previa').hidden = false;
    } catch {
      mostrarErro('erro-visao', 'Não foi possível ler essa imagem.');
    }
  });

  /* ---------- Alerta de dados sensíveis ---------- */

  function verificarObservacao() {
    const achados = Nutricao.detectarDadosSensiveis($('observacao').value);
    $('alerta-sensivel').hidden = achados.length === 0;
    $('alerta-sensivel').textContent = achados.length
      ? `⚠️ Sua observação parece conter ${achados.join(', ')}. Apague antes de enviar.`
      : '';
    return achados;
  }
  $('observacao').addEventListener('input', verificarObservacao);

  /* ---------- Voz para texto ---------- */

  const blobParaBase64 = (blob) => new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result.split(',')[1]);
    leitor.onerror = falha;
    leitor.readAsDataURL(blob);
  });

  /* O navegador grava em WebM ou MP4; convertemos para WAV mono 16 kHz, que a API aceita sempre. */
  async function paraWav(blob) {
    const contexto = new AudioContext();
    const origem = await contexto.decodeAudioData(await blob.arrayBuffer());
    await contexto.close();
    const taxa = 16000;
    const offline = new OfflineAudioContext(1, Math.ceil(origem.duration * taxa), taxa);
    const fonte = offline.createBufferSource();
    fonte.buffer = origem;
    fonte.connect(offline.destination);
    fonte.start();
    const amostras = (await offline.startRendering()).getChannelData(0);

    const dados = new DataView(new ArrayBuffer(44 + amostras.length * 2));
    const escrever = (pos, txt) => [...txt].forEach((c, i) => dados.setUint8(pos + i, c.charCodeAt(0)));
    escrever(0, 'RIFF'); dados.setUint32(4, 36 + amostras.length * 2, true); escrever(8, 'WAVE');
    escrever(12, 'fmt '); dados.setUint32(16, 16, true); dados.setUint16(20, 1, true); dados.setUint16(22, 1, true);
    dados.setUint32(24, taxa, true); dados.setUint32(28, taxa * 2, true); dados.setUint16(32, 2, true); dados.setUint16(34, 16, true);
    escrever(36, 'data'); dados.setUint32(40, amostras.length * 2, true);
    amostras.forEach((a, i) => dados.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a)) * 0x7fff, true));
    return new Blob([dados], { type: 'audio/wav' });
  }

  $('gravar').addEventListener('click', async () => {
    if (gravador?.state === 'recording') return gravador.stop();
    mostrarErro('erro-visao', '');
    if (!exigirConsentimento('erro-visao')) return;
    if (!chave()) return mostrarErro('erro-visao', 'Informe a chave da API no topo da página.');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return mostrarErro('erro-visao', 'Este navegador não grava áudio. Digite a observação.');
    }
    $('gravar').disabled = true;
    let microfone;
    try {
      microfone = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      $('gravar').disabled = false;
      return mostrarErro('erro-visao', 'Microfone indisponível ou sem permissão. Digite a observação.');
    }
    const pedacos = [];
    gravador = new MediaRecorder(microfone);
    gravador.ondataavailable = (e) => pedacos.push(e.data);
    gravador.onstop = async () => {
      clearTimeout(limite);
      microfone.getTracks().forEach((t) => t.stop());
      $('gravar').textContent = '🎙️ Ditar observação';
      $('gravar').disabled = true;
      $('status-voz').textContent = 'Transcrevendo…';
      try {
        const wav = await paraWav(new Blob(pedacos, { type: gravador.mimeType }));
        const texto = await Api.transcrever(chave(), await blobParaBase64(wav));
        const atual = $('observacao').value.trim();
        $('observacao').value = `${atual} ${texto}`.trim().slice(0, 300);
        verificarObservacao();
        $('status-voz').textContent = 'Transcrito. Confira o texto antes de analisar.';
      } catch (e) {
        $('status-voz').textContent = '';
        mostrarErro('erro-visao', `Transcrição: ${e.message || 'falha ao processar o áudio.'}`);
      } finally {
        $('gravar').disabled = false;
      }
    };
    gravador.start();
    const limite = setTimeout(() => gravador.state === 'recording' && gravador.stop(), MAX_SEGUNDOS * 1000);
    $('gravar').disabled = false;
    $('gravar').textContent = '⏹️ Parar gravação';
    $('status-voz').textContent = `Gravando (máx. ${MAX_SEGUNDOS} s)…`;
  });

  /* ---------- Análise da imagem ---------- */

  function limparAudio() {
    $('audio').pause();
    $('audio').removeAttribute('src');
    $('audio').hidden = true;
    if (urlAudio) URL.revokeObjectURL(urlAudio);
    urlAudio = null;
  }

  function limparOrientacao() {
    geracao++;
    limparAudio();
    $('bloco-texto').hidden = true;
    $('status-texto').textContent = '';
    $('status-fala').textContent = '';
    mostrarErro('erro-texto', '');
    mostrarErro('erro-fala', '');
  }

  function descartarResultado() {
    analise = null;
    registro = null;
    limparOrientacao();
    $('status-visao').textContent = '';
    $('resultado').hidden = true;
    $('orientacao').hidden = true;
    $('revisado').checked = false;
    $('orientar').disabled = true;
  }

  $('analisar').addEventListener('click', async () => {
    mostrarErro('erro-visao', '');
    if (!foto) return mostrarErro('erro-visao', 'Escolha a foto da refeição.');
    if (!exigirConsentimento('erro-visao')) return;
    if (verificarObservacao().length) {
      return mostrarErro('erro-visao', 'Remova os dados pessoais ou de saúde da observação.');
    }
    descartarResultado();
    const pedido = geracao;
    const enviada = foto;
    $('analisar').disabled = true;
    $('status-visao').textContent = 'Analisando a imagem…';
    try {
      const resposta = Nutricao.normalizarAnalise(
        await Api.analisarImagem(chave(), enviada.base64, $('observacao').value.trim()));
      if (pedido !== geracao) return;
      $('status-visao').textContent = '';
      if (!resposta.ehComida) {
        return mostrarErro('erro-visao', `Fora do escopo: ${resposta.motivo || 'não identifiquei uma refeição nesta foto.'}`);
      }
      analise = resposta;
      registro = { hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), miniatura: enviada.miniatura };
      mostrarAnalise();
      salvar(true);
    } catch (e) {
      if (pedido !== geracao) return;
      $('status-visao').textContent = '';
      mostrarErro('erro-visao', `Análise de imagem: ${e.message}`);
    } finally {
      $('analisar').disabled = false;
    }
  });

  /* ---------- Resultado editável (supervisão humana) ---------- */

  const resumoItem = (item) => {
    const v = Nutricao.valoresDoItem(item);
    return `${Math.round(v.kcal)} kcal · P ${v.proteina.toFixed(1)} g · C ${v.carboidrato.toFixed(1)} g · G ${v.gordura.toFixed(1)} g`;
  };

  function mostrarTotais() {
    const t = Nutricao.totalizar(analise.itens);
    $('totais').replaceChildren(...[
      ['Peso', `${t.peso} g`], ['Calorias', `${t.kcal} kcal`], ['Proteínas', `${t.proteina} g`],
      ['Carboidratos', `${t.carboidrato} g`], ['Gorduras', `${t.gordura} g`],
    ].map(([rotulo, valor]) => {
      const caixa = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = rotulo;
      dd.textContent = valor;
      caixa.append(dt, dd);
      return caixa;
    }));
  }

  function alterado() {
    limparOrientacao();
    delete registro.orientacao; // o texto antigo não vale para os valores corrigidos
    $('revisado').checked = false;
    $('orientar').disabled = true;
    mostrarTotais();
    salvar(false);
  }

  function criarItem(item) {
    const linha = document.createElement('div');
    linha.className = 'item';
    const nome = document.createElement('input');
    nome.type = 'text';
    nome.maxLength = 60;
    nome.value = item.nome;
    nome.setAttribute('aria-label', 'Nome do alimento');
    const peso = document.createElement('input');
    peso.type = 'number';
    peso.min = 0;
    peso.max = 3000;
    peso.value = item.peso;
    peso.setAttribute('aria-label', `Peso de ${item.nome} em gramas`);
    const unidade = document.createElement('span');
    unidade.textContent = 'g';
    const detalhe = document.createElement('p');
    detalhe.textContent = resumoItem(item);

    nome.addEventListener('input', () => {
      item.nome = nome.value;
      alterado();
    });
    nome.addEventListener('change', () => {
      detalhe.textContent = `${resumoItem(item)} · nome corrigido: os valores por 100 g continuam os da estimativa original`;
    });
    peso.addEventListener('input', () => {
      item.peso = Math.min(3000, Math.max(0, Number(peso.value) || 0));
      detalhe.textContent = resumoItem(item);
      alterado();
    });
    linha.append(nome, peso, unidade, detalhe);
    return linha;
  }

  function mostrarAnalise() {
    $('nome-prato').textContent = analise.prato;
    $('confianca').textContent = analise.confianca;
    $('premissas').textContent = analise.premissas;
    $('itens').replaceChildren(...analise.itens.map(criarItem));
    mostrarTotais();
    $('resultado').hidden = false;
    $('orientacao').hidden = false;
  }

  $('revisado').addEventListener('change', (e) => { $('orientar').disabled = !e.target.checked; });

  /* ---------- Orientação (LLM) e áudio (TTS) ---------- */

  $('orientar').addEventListener('click', async () => {
    limparOrientacao();
    const pedido = geracao;
    if (!analise || !$('revisado').checked || !exigirConsentimento('erro-texto')) return;
    const itens = analise.itens.filter((i) => i.peso > 0).map((i) => ({ nome: i.nome, peso_g: i.peso }));
    if (!itens.length) return mostrarErro('erro-texto', 'Informe o peso de pelo menos um alimento.');
    if (Nutricao.detectarDadosSensiveis(itens.map((i) => i.nome).join(' ')).length) {
      return mostrarErro('erro-texto', 'Há dados pessoais ou de saúde no nome de um alimento. Corrija.');
    }
    $('orientar').disabled = true;
    $('status-texto').textContent = 'Escrevendo a orientação…';
    try {
      const texto = await Api.gerarOrientacao(chave(), { itens, totais: Nutricao.totalizar(analise.itens) });
      if (pedido !== geracao) return;
      $('status-texto').textContent = '';
      $('texto-orientacao').textContent = texto;
      $('bloco-texto').hidden = false;
      registro.orientacao = texto;
      salvar(false);
    } catch (e) {
      if (pedido !== geracao) return;
      $('status-texto').textContent = '';
      mostrarErro('erro-texto', `Orientação: ${e.message}`);
    } finally {
      $('orientar').disabled = !$('revisado').checked;
    }
  });

  $('ouvir').addEventListener('click', async () => {
    if (!analise) return;
    mostrarErro('erro-fala', '');
    limparAudio();
    const pedido = geracao;
    const t = Nutricao.totalizar(analise.itens);
    const fala = `Estimativa gerada por inteligência artificial. ${analise.prato}: cerca de ${t.kcal} quilocalorias, ` +
      `${t.proteina} gramas de proteína, ${t.carboidrato} de carboidrato e ${t.gordura} de gordura. ${$('texto-orientacao').textContent}`;
    $('ouvir').disabled = true;
    $('status-fala').textContent = 'Gerando áudio…';
    try {
      const audio = await Api.falar(chave(), fala);
      if (pedido !== geracao) return;
      const bytes = Uint8Array.from(atob(audio.data), (c) => c.charCodeAt(0));
      urlAudio = URL.createObjectURL(new Blob([bytes], { type: audio.mimeType || 'audio/wav' }));
      $('audio').src = urlAudio;
      $('audio').hidden = false;
      $('status-fala').textContent = 'Voz sintética.';
      $('audio').play().catch(() => {}); // se o navegador bloquear, o controle fica visível
    } catch (e) {
      if (pedido !== geracao) return;
      $('status-fala').textContent = '';
      mostrarErro('erro-fala', `Áudio: ${e.message}`);
    } finally {
      $('ouvir').disabled = false;
    }
  });

  /* ---------- Histórico da sessão ---------- */

  function lerHistorico() {
    try {
      const salvo = JSON.parse(sessionStorage.getItem(CHAVE_HISTORICO));
      return Array.isArray(salvo) ? salvo : [];
    } catch {
      return memoria;
    }
  }

  function gravarHistorico(lista) {
    memoria = lista;
    try { sessionStorage.setItem(CHAVE_HISTORICO, JSON.stringify(lista)); } catch { /* fica só em memória */ }
  }

  function salvar(novo) {
    const lista = lerHistorico();
    Object.assign(registro, { prato: analise.prato, total: Nutricao.totalizar(analise.itens) });
    if (novo) {
      registro.id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      lista.unshift({ ...registro });
    } else {
      const i = lista.findIndex((r) => r.id === registro.id);
      if (i >= 0) lista[i] = { ...registro };
    }
    gravarHistorico(lista.slice(0, 15));
    mostrarHistorico();
  }

  function mostrarHistorico() {
    const lista = lerHistorico();
    $('limpar').hidden = lista.length === 0;
    if (!lista.length) {
      const vazio = document.createElement('li');
      vazio.textContent = 'Nenhuma refeição analisada ainda.';
      return $('historico').replaceChildren(vazio);
    }
    $('historico').replaceChildren(...lista.map((r) => {
      const li = document.createElement('li');
      const img = document.createElement('img');
      img.src = r.miniatura;
      img.alt = '';
      const texto = document.createElement('div');
      const titulo = document.createElement('strong');
      titulo.textContent = `${r.hora} · ${r.prato}`;
      const valores = document.createElement('div');
      valores.className = 'dica';
      valores.textContent = `${r.total.peso} g · ${r.total.kcal} kcal · P ${r.total.proteina} · C ${r.total.carboidrato} · G ${r.total.gordura}`;
      texto.append(titulo, valores);
      if (r.orientacao) {
        const detalhe = document.createElement('details');
        const resumo = document.createElement('summary');
        resumo.textContent = 'Orientação (IA)';
        detalhe.append(resumo, document.createTextNode(r.orientacao));
        texto.append(detalhe);
      }
      li.append(img, texto);
      return li;
    }));
  }

  $('limpar').addEventListener('click', () => {
    gravarHistorico([]);
    mostrarHistorico();
  });

  $('ver-chave').addEventListener('click', () => {
    const oculto = $('chave').type === 'password';
    $('chave').type = oculto ? 'text' : 'password';
    $('ver-chave').textContent = oculto ? 'Ocultar' : 'Mostrar';
  });

  mostrarHistorico();
})();
