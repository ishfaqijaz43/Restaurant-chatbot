import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function createDB(filename=':memory:'){
 const conn=new DatabaseSync(filename);conn.exec('PRAGMA foreign_keys=ON;');conn.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));conn.exec(readFileSync(new URL('../migrations/0002_whatsapp_test.sql',import.meta.url),'utf8'));conn.exec(readFileSync(new URL('../migrations/0003_wa_diagnostics.sql',import.meta.url),'utf8'));
 class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}async first(){return conn.prepare(this.sql).get(...this.args)||null;}async all(){return {results:conn.prepare(this.sql).all(...this.args)};}async run(){const r=conn.prepare(this.sql).run(...this.args);return {success:true,meta:{changes:Number(r.changes)}};}runSync(){const r=conn.prepare(this.sql).run(...this.args);return {success:true,meta:{changes:Number(r.changes)}};}}
 return {prepare:sql=>new Statement(sql),async batch(statements){conn.exec('BEGIN IMMEDIATE');try{const results=statements.map(s=>s.runSync());conn.exec('COMMIT');return results;}catch(e){conn.exec('ROLLBACK');throw e;}},close:()=>conn.close()};
}
