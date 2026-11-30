import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import fs from 'node:fs';
const env = await initializeTestEnvironment({ projectId: 'demo-geofon', firestore: { rules: fs.readFileSync(process.env.REGRAS || 'firestore.rules','utf8'), host:'127.0.0.1', port:8080 } });
const ctx = (uid)=>env.authenticatedContext(uid,{email:uid+'@x.com',email_verified:true}).firestore();
async function seed(leak){ await env.clearFirestore(); await env.withSecurityRulesDisabled(async c=>{ const f=c.firestore();
  await setDoc(doc(f,'usuarios','a'),{role:'tecnico',setor:'SEPES'}); await setDoc(doc(f,'usuarios','b'),{role:'tecnico',setor:'SEPES'});
  await setDoc(doc(f,'leaks','L'),leak); }); }
async function t(nome, leak, upd){ await seed(leak); try{ await setDoc(doc(ctx('b'),'leaks','L'),upd,{merge:true}); console.log('PERMITIU', nome);}catch(e){ console.log('bloqueou', nome);} }
const base={setor:'SEPES',tipo:'Ramal',pendenteComplementacao:false,criadoPor:'a'};
await t('A completo, editavelAte futuro, desc', {...base, editavelAte:Date.now()+3600e3}, {desc:'x'});
await t('B completo, editavelAte 0, desc', {...base, editavelAte:0}, {desc:'x'});
await t('C completo sem editavelAte, desc', {...base}, {desc:'x'});
await t('D completo, editavelAte futuro, tipo', {...base, editavelAte:Date.now()+3600e3}, {tipo:'Rede'});
await t('E sem campo pendente, tipo Ramal', {setor:'SEPES',tipo:'Ramal',criadoPor:'a',editavelAte:0}, {desc:'x'});
await env.cleanup();
