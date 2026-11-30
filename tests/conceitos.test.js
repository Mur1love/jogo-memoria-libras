import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('DVC_CONCEITOS deve conter pelo menos 6 conceitos válidos com todos os campos obrigatórios', () => {
  const code = fs.readFileSync('js/data/conceitos.js', 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  const conceitos = sandbox.window.DVC_CONCEITOS;
  assert.ok(Array.isArray(conceitos), 'DVC_CONCEITOS deve ser um array');
  assert.ok(conceitos.length >= 6, 'Deve haver ao menos 6 conceitos para o Nível 1');

  const requiredFields = ['id', 'palavra', 'definicao', 'categoria', 'tema', 'video', 'imagem', 'cor', 'forma'];
  for (const c of conceitos) {
    for (const field of requiredFields) {
      assert.ok(c[field], `Conceito ${c.id || 'desconhecido'} deve possuir o campo ${field}`);
    }
    assert.strictEqual(c.palavra, c.palavra.toUpperCase(), `Palavra ${c.palavra} deve estar em caixa alta`);
  }
});

test('temas disponíveis possuem metadados visuais e Escola contém os seis conceitos do piloto', () => {
  const code = fs.readFileSync('js/data/conceitos.js', 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  const conceitos = sandbox.window.DVC_CONCEITOS;
  const temas = sandbox.window.DVC_TEMAS;
  assert.ok(Array.isArray(temas), 'DVC_TEMAS deve ser um array');
  assert.deepStrictEqual(Array.from(temas, tema => tema.id).sort(), ['computacao', 'escola']);
  for (const tema of temas) {
    assert.ok(tema.nome && tema.cor && tema.forma, `Tema ${tema.id} precisa de nome, cor e forma`);
  }
  const conceitosLocais = Array.from(conceitos);
  assert.strictEqual(conceitosLocais.filter(conceito => conceito.tema === 'computacao').length, 8);
  assert.deepStrictEqual(
    conceitosLocais.filter(conceito => conceito.tema === 'escola').map(conceito => conceito.id).sort(),
    ['cadeira', 'caneta', 'livro', 'mesa', 'mochila', 'quadro']
  );
});
