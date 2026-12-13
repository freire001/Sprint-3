// Executar: node --test
const test = require('node:test');
const assert = require('node:assert');
const N = require('../js/nutricao.js');

const item = { nome: 'Arroz', peso_g: 150, kcal_100g: 128, proteina_100g: 2.5, carboidrato_100g: 28, gordura_100g: 0.2 };

test('totaliza proporcionalmente ao peso', () => {
  const a = N.normalizarAnalise({ eh_comida: true, itens: [item] });
  assert.deepStrictEqual(N.totalizar(a.itens), { peso: 150, kcal: 192, proteina: 4, carboidrato: 42, gordura: 0 });
});

test('recusa o que não é comida ou não tem itens', () => {
  assert.strictEqual(N.normalizarAnalise({ eh_comida: false, itens: [item] }).ehComida, false);
  assert.strictEqual(N.normalizarAnalise({ eh_comida: true, itens: [] }).ehComida, false);
  assert.strictEqual(N.normalizarAnalise(null).ehComida, false);
});

test('limita valores absurdos e ignora negativos', () => {
  const a = N.normalizarAnalise({ eh_comida: true, itens: [{ ...item, peso_g: 99999, kcal_100g: 5000, gordura_100g: -3 }] });
  assert.strictEqual(a.itens[0].peso, 3000);
  assert.strictEqual(a.itens[0].por100g.kcal, 900);
  assert.strictEqual(a.itens[0].por100g.gordura, 0);
});

test('detecta dados sensíveis sem alarmar em texto comum', () => {
  assert.deepStrictEqual(N.detectarDadosSensiveis('suco sem açúcar, prato de 26 cm, 200 ml'), []);
  assert.ok(N.detectarDadosSensiveis('meu CPF é 123.456.789-09').includes('CPF'));
  assert.ok(N.detectarDadosSensiveis('a@b.com').includes('e-mail'));
  assert.ok(N.detectarDadosSensiveis('sou diabético').includes('informação de saúde'));
});
