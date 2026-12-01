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

test('temas disponíveis possuem metadados visuais e cada tema tem 16 conceitos', () => {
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
  assert.strictEqual(conceitosLocais.filter(conceito => conceito.tema === 'computacao').length, 16);
  assert.strictEqual(conceitosLocais.filter(conceito => conceito.tema === 'escola').length, 16);
});

test('o tema Computação traz a lista-alvo e a reserva de conceitos do PRD', () => {
  const code = fs.readFileSync('js/data/conceitos.js', 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  const ids = Array.from(sandbox.window.DVC_CONCEITOS)
    .filter(conceito => conceito.tema === 'computacao')
    .map(conceito => conceito.id)
    .sort();
  assert.deepStrictEqual(ids, [
    'algoritmo', 'arquivo', 'backup', 'bug', 'computador', 'dados', 'email',
    'internet', 'nuvem', 'programa', 'rede', 'senha', 'site', 'teclado', 'tela', 'virus'
  ]);
});

test('o tema Escola traz os seis conceitos do piloto e os dez termos novos', () => {
  const code = fs.readFileSync('js/data/conceitos.js', 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  const ids = Array.from(sandbox.window.DVC_CONCEITOS)
    .filter(conceito => conceito.tema === 'escola')
    .map(conceito => conceito.id)
    .sort();
  assert.deepStrictEqual(ids, [
    'aula', 'biblioteca', 'borracha', 'cadeira', 'caderno', 'caneta', 'diretor',
    'lapis', 'livro', 'mesa', 'mochila', 'papel', 'professor', 'quadro', 'relogio', 'tesoura'
  ]);
});

test('todo conceito tem a ilustração SVG correspondente em assets/img', () => {
  const code = fs.readFileSync('js/data/conceitos.js', 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  for (const conceito of sandbox.window.DVC_CONCEITOS) {
    assert.ok(
      fs.existsSync(conceito.imagem),
      `Falta a ilustração ${conceito.imagem} do conceito ${conceito.id}`
    );
  }
});
