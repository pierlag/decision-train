import { DEFAULT_LANG, parseLang, t, tx } from '../shared/i18n';
import { createApp } from './app';
import { isConfigured, loadConfig, loadEnvFileIfPresent, effectiveAuth } from './config';

loadEnvFileIfPresent();
const cfg = loadConfig();
const app = createApp(cfg);
/* Langue des lignes affichées dans la console : APP_LANG, sinon LANG du système, sinon français. */
const lang = parseLang(process.env.APP_LANG) ?? parseLang(process.env.LANG) ?? DEFAULT_LANG;

app
  .listen()
  .then((addr) => {
    const url = `http://${addr.address === '::1' ? '[::1]' : addr.address}:${addr.port}`;
    const azure = isConfigured(cfg)
      ? t(lang, 'server.console.azureOn', { deployment: String(cfg.deployment), auth: effectiveAuth(cfg) })
      : t(lang, 'server.console.azureOff');
    const mode = cfg.publicHosts.length ? t(lang, 'server.console.hosted', { hosts: cfg.publicHosts.join(', ') }) : t(lang, 'server.console.loopback');
    console.log(t(lang, 'server.console.title'));
    console.log(t(lang, 'server.console.address', { url, mode }));
    console.log(t(lang, 'server.console.provider', { text: azure }));
    for (const p of cfg.problems) console.log(t(lang, 'server.console.note', { text: tx(lang, p) }));
  })
  .catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') console.error(t(lang, 'server.console.portBusy', { port: String(cfg.port) }));
    else console.error(t(lang, 'server.console.startFailed', { message: e.message }));
    process.exit(1);
  });

const stop = (): void => {
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
