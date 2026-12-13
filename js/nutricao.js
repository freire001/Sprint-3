/* Regras puras do Nutrifoto (sem DOM e sem rede), para poderem ser testadas com Node. */
(function (raiz) {
  'use strict';

  const CAMPOS = ['kcal', 'proteina', 'carboidrato', 'gordura'];

  const numero = (v, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
  };

  /* Valida a resposta do modelo: o esquema garante o formato, não o bom senso dos valores. */
  function normalizarAnalise(bruto) {
    const itens = (Array.isArray(bruto?.itens) ? bruto.itens : []).slice(0, 15).map((item) => {
      const por100g = {
        kcal: numero(item?.kcal_100g, 900),
        proteina: numero(item?.proteina_100g, 100),
        carboidrato: numero(item?.carboidrato_100g, 100),
        gordura: numero(item?.gordura_100g, 100),
      };
      return { nome: String(item?.nome || 'Alimento').slice(0, 60), peso: Math.round(numero(item?.peso_g, 3000)), por100g };
    }).filter((item) => item.peso > 0);

    return {
      ehComida: bruto?.eh_comida === true && itens.length > 0,
      motivo: String(bruto?.motivo || '').slice(0, 200),
      prato: String(bruto?.nome_prato || 'Refeição').slice(0, 80),
      confianca: ['alta', 'média', 'baixa'].includes(bruto?.confianca) ? bruto.confianca : 'baixa',
      premissas: String(bruto?.premissas || '').slice(0, 300),
      itens,
    };
  }

  function valoresDoItem(item) {
    const fator = item.peso / 100;
    return Object.fromEntries(CAMPOS.map((c) => [c, item.por100g[c] * fator]));
  }

  function totalizar(itens) {
    const total = { peso: 0, kcal: 0, proteina: 0, carboidrato: 0, gordura: 0 };
    for (const item of itens) {
      total.peso += item.peso;
      const v = valoresDoItem(item);
      for (const c of CAMPOS) total[c] += v[c];
    }
    for (const c of Object.keys(total)) total[c] = Math.round(total[c]);
    return total;
  }

  /* Alerta de dados sensíveis no texto livre. Heurística: pega o óbvio, não garante nada. */
  function detectarDadosSensiveis(texto) {
    const regras = [
      ['CPF', /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/],
      ['e-mail', /[^\s@]+@[^\s@]+\.[^\s@]+/],
      ['telefone', /(\(?\d{2}\)?\s?)?\b9?\d{4}-?\d{4}\b/],
      ['informação de saúde', /diab[eé]t|insulina|al[eé]rgi|gr[aá]vid|gesta[nç]|anorexi|bulimi|hipertens|colesterol|c[aâ]ncer|rem[eé]dio|medicamento/i],
    ];
    return regras.filter(([, r]) => r.test(texto)).map(([nome]) => nome);
  }

  const Nutricao = { normalizarAnalise, valoresDoItem, totalizar, detectarDadosSensiveis };
  if (typeof module !== 'undefined') module.exports = Nutricao;
  else raiz.Nutricao = Nutricao;
})(this);
