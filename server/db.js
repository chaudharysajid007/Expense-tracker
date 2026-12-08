const path = require('path');
const dns = require('dns');
const { MongoClient } = require('mongodb');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}
dns.setServers(['8.8.8.8', '1.1.1.1']); // Termux DNS fix

module.exports = async function connect() {
  if (!process.env.MONGODB_URI) throw new Error('.env mein MONGODB_URI nahi mili');
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  return client.db('kharcha');
};
