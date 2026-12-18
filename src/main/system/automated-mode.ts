export const automatedMode = Boolean(
  process.env['LUCENT_SMOKE_TEST'] === '1' ||
  process.env['LUCENT_CDP_VERIFY'] === '1' ||
  process.env['LUCENT_MEM_BENCH'] === '1' ||
  process.env['LUCENT_LOAD_BENCH'] === '1' ||
  process.env['LUCENT_MEM_PROFILE'] === '1' ||
  process.env['LUCENT_FEATURES_VERIFY'] === '1' ||
  process.env['LUCENT_VAULT_VERIFY'] === '1' ||
  process.env['LUCENT_VAULT_IMPORT_STDIN'] === '1' ||
  process.env['LUCENT_CHROME_NATIVE_VERIFY'] === '1' ||
  process.env['LUCENT_MCP_VERIFY'] === '1' ||
  process.env['LUCENT_CAPTURE_PATH']
)
