# Nutrifoto

MVP web que estima, a partir da foto de uma refeição, o nome dos alimentos, o peso, as calorias e os macronutrientes, gera uma orientação educativa e lê o resumo em voz alta.

**Autor(es):** Lucas Freire · João Lucas
**Aplicação publicada:** https://freire001.github.io/Sprint-3/

## Serviços de IA

| Tipo de serviço | Modelo (Gemini API) | Entrada → saída | Onde está no código |
|---|---|---|---|
| Visão computacional | `gemini-3.5-flash-lite` | foto + observação → JSON com itens, peso e valores por 100 g | `Api.analisarImagem` |
| LLM de texto | `gemini-3.5-flash-lite` | itens revisados → orientação curta | `Api.gerarOrientacao` |
| Voz: fala → texto | `gemini-transcribe-1` | ditado → observação (reserva: `gemini-3.5-flash-lite`) | `Api.transcrever` |
| Voz: texto → fala | `gemini-3.8-flash-lite-tts` | resumo → áudio WAV | `Api.falar` |

Visão e texto usam o mesmo modelo, mas são serviços de tipos diferentes (imagem → dados e texto → texto). A voz é o terceiro tipo.

## Fluxo

1. O usuário informa a chave, confirma o aviso de privacidade e escolhe a foto.
2. Opcionalmente dita uma observação (fala → texto).
3. A visão computacional devolve um JSON seguindo um esquema fixo.
4. O usuário revisa nomes e pesos; o app recalcula os totais no próprio navegador (`peso × valor por 100 g ÷ 100`).
5. Só após marcar "Revisei" o LLM gera a orientação.
6. O resumo pode ser ouvido (texto → fala).

## Como configurar e executar

1. Crie uma chave em [Google AI Studio](https://aistudio.google.com/apikey).
2. Sirva a pasta localmente: `python -m http.server 8000`
3. Abra `http://localhost:8000` e cole a chave no campo da página.

O microfone só funciona em `localhost` ou HTTPS. Não há etapa de build nem dependências no app.

### Publicar no GitHub Pages

No repositório: **Settings → Pages → Deploy from a branch → main → /(root)**.

## Estrutura

```
index.html        interface e política de segurança (CSP)
css/style.css     estilos
js/nutricao.js    regras puras: validação, cálculo, alerta de dados sensíveis
js/api.js         chamadas aos serviços de IA e mensagens de erro
js/app.js         interface, orquestração, histórico
tests/            testes unitários e de ponta a ponta
docs/             IS Canvas e mapa de riscos
```

## Testes

```
node --test                      # regras de cálculo e validação
pip install playwright pillow && playwright install chromium
python tests/e2e.py              # fluxo completo com a API simulada
```

O teste de ponta a ponta **simula** as respostas do Google: ele verifica a interface e o tratamento de erros, não a qualidade das estimativas.

## Limitações

- O peso é estimado a partir de uma única imagem, sem balança nem referência de escala.
- Os valores por 100 g vêm do modelo, não de uma tabela oficial (como a TACO). Ao renomear um item, eles não são recalculados.
- Ingredientes ocultos (óleo, açúcar, recheio) não aparecem na foto.
- O alerta de dados sensíveis é uma busca por padrões no texto; não analisa a foto nem o áudio.
- A chave é usada direto do navegador, o que serve a um protótipo. Em produção, um servidor intermediário a protegeria.

## Uso de IA no desenvolvimento

O assistente Claude (Anthropic) pesquisou a documentação das APIs e gerou a primeira versão da interface (HTML e CSS), do JavaScript (chamadas, fluxo, histórico, erros e controles éticos), dos testes e da documentação. Ele executou os testes automatizados com a API simulada.

**Validado ou ajustado pelo aluno/dupla** (preencha com o que você realmente fizer):

- [x] Testei os serviços com uma chave real
- [x] Comparei estimativas com alimentos pesados em balança
- [x] Li o código e sei explicar cada chamada e cada tratamento de erro
- Ajustes que fiz: Não foram necessários ajustes, os testes realizados envolveram testar o áudio, acurácia das estimativas, detecção correta dos alimentos e rejeição de imagens não relacionadas ao projeto.
