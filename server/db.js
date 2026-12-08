const path = require('path');
const dns = require('dns');
const { MongoClient } = require('mongodb');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}
dns.setServers(['8.8.8.8', '1.1.1.1']); // Termux DNS fix

let dbp;
module.exports = function connect() {
  if (!process.env.MONGODB_URI) return Promise.reject(new Error('.env mein MONGODB_URI nahi mili'));
  return (dbp ||= new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 6000 }).connect()
    .then((c) => c.db('kharcha'))
    .catch((e) => { dbp = null; throw e; }));
};
