import { getDb, seedDatabaseIfEmpty } from '../server/db.ts';

console.log('Initialisation et importation des données territoriales AGNIGBAN IA...');
const db = getDb();
seedDatabaseIfEmpty(db, true);

const tCount = (db.prepare('SELECT COUNT(*) as c FROM territories').get() as { c: number }).c;
const iCount = (db.prepare('SELECT COUNT(*) as c FROM indicators').get() as { c: number }).c;
const pCount = (db.prepare('SELECT COUNT(*) as c FROM places').get() as { c: number }).c;
const sCount = (db.prepare('SELECT COUNT(*) as c FROM sources').get() as { c: number }).c;

console.log(`Importation terminée : ${tCount} territoires, ${iCount} indicateurs, ${pCount} lieux, ${sCount} sources.`);
