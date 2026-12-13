const modes = Object.freeze({
  production: Object.freeze({ id: 'production', directory: 'SoelVariedades', title: 'Soel Variedades' }),
  training: Object.freeze({ id: 'training', directory: 'SoelVariedades-TREINO', title: 'Soel Variedades — TREINAMENTO' }),
  homologation: Object.freeze({ id: 'homologation', directory: 'SoelVariedades-HOMOLOGACAO', title: 'Soel Variedades — HOMOLOGAÇÃO' })
});

function selectMode(argv) {
  const training = argv.includes('--training');
  const homologation = argv.includes('--homologation');
  if (training && homologation) throw Error('Selecione apenas um ambiente.');
  return modes[training ? 'training' : homologation ? 'homologation' : 'production'];
}

function backendEnv(source, mode, home, port, instance) {
  if (modes[mode.id] !== mode) throw Error('Ambiente inválido.');
  const env = { ...source };
  for (const k of Object.keys(env)) {
    if (/^(SOEL_HOME|SOEL_PORT|SOEL_INSTANCE|SOEL_TRAINING|SOEL_HOMOLOGATION|SOEL_DESKTOP_STDIN|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS)$/i.test(k)
        || (mode.id !== 'production' && /^SOEL_R2_/i.test(k))) delete env[k];
  }
  return Object.assign(env, {
    SOEL_HOME: home,
    SOEL_PORT: String(port),
    SOEL_INSTANCE: instance,
    SOEL_TRAINING: String(mode.id === 'training'),
    SOEL_HOMOLOGATION: String(mode.id === 'homologation'),
    SOEL_DESKTOP_STDIN: 'true'
  });
}

module.exports = { selectMode, backendEnv };
