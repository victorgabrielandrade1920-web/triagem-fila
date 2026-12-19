import { configDoAmbiente, prepararBanco } from '../src/db.js';

const config = configDoAmbiente();
await prepararBanco(config);
console.log(`Banco "${config.database}" pronto.`);
