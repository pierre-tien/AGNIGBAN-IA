import { getDb } from '../server/db.ts';
import {
  applyPortalSnapshotToDb,
  collectOfficialTogoPortals,
  savePortalSnapshotToDisk
} from '../server/portalSync.ts';

async function main() {
  console.log('Synchronisation en direct avec https://geodata.gouv.tg et https://opendata.gouv.tg ...');
  const snapshot = await collectOfficialTogoPortals();
  savePortalSnapshotToDisk(snapshot);
  console.log('Snapshot sauvegardé :', {
    syncedAt: snapshot.syncedAt,
    portalStats: snapshot.portalStats,
    prefectureSexPopulations: snapshot.prefectureSexPopulations.length,
    places: snapshot.places.length,
    indicators: snapshot.indicators.length,
    datasets: snapshot.datasets.length,
    warnings: snapshot.warnings
  });

  const db = getDb();
  const res = applyPortalSnapshotToDb(db, snapshot);
  console.log('Application dans SQLite terminée :', res);
}

main().catch((err) => {
  console.error('Échec synchronisation :', err);
  process.exit(1);
});
