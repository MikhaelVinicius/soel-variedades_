const { test } = require('node:test');
const assert = require('node:assert/strict');
const { selectMode, backendEnv } = require('./mode.cjs');

test('produção é padrão; três ambientes usam diretórios diferentes', () => {
  const prod = selectMode([]);
  const training = selectMode(['--training']);
  const homologation = selectMode(['--homologation']);
  assert.equal(prod.directory, 'SoelVariedades');
  assert.equal(training.directory, 'SoelVariedades-TREINO');
  assert.equal(homologation.directory, 'SoelVariedades-HOMOLOGACAO');
  assert.equal(new Set([prod.directory, training.directory, homologation.directory]).size, 3);
});

test('rejeita seleção ambígua de ambiente', () => {
  assert.throws(() => selectMode(['--training', '--homologation']));
});

test('somente treinamento habilita simulador; somente produção recebe R2', () => {
  const source = { SOEL_R2_SECRET: 'fake', soel_r2_access: 'fake', SOEL_TRAINING: 'true', SOEL_HOME: 'wrong', SOEL_HOMOLOGATION: 'true', JAVA_TOOL_OPTIONS: 'wrong' };
  for (const args of [[], ['--training'], ['--homologation']]) {
    const mode = selectMode(args);
    const env = backendEnv(source, mode, mode.directory, 12345, 'nonce');
    assert.equal(env.SOEL_HOME, mode.directory);
    assert.equal(env.SOEL_PORT, '12345');
    assert.equal(env.SOEL_INSTANCE, 'nonce');
    assert.equal(env.SOEL_TRAINING, String(mode.id === 'training'));
    assert.equal(env.SOEL_HOMOLOGATION, String(mode.id === 'homologation'));
    assert.equal(env.SOEL_DESKTOP_STDIN, 'true');
    assert.equal(env.JAVA_TOOL_OPTIONS, undefined);
    assert.equal(env.SOEL_R2_SECRET, mode.id === 'production' ? 'fake' : undefined);
    assert.equal(env.soel_r2_access, mode.id === 'production' ? 'fake' : undefined);
  }
  assert.equal(source.SOEL_HOME, 'wrong');
});
