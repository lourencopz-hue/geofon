// Bateria de testes das regras do Firestore do GeoFon (emulador).
// Uso: firebase emulators:exec --only firestore "node test/regras.test.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp, arrayUnion } from 'firebase/firestore';
import fs from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'geofon-regras-teste',
  firestore: { rules: fs.readFileSync(process.env.REGRAS || 'firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
});

const PERFIS = {
  dipeo:    { uid: 'u_dipeo', email: 'lourencopz@gmail.com', role: 'admin', setor: 'SEPES' },
  adminS:   { uid: 'u_adminS', email: 'admin@casan.com.br', role: 'admin', setor: 'SEPES' },
  supS:     { uid: 'u_supS', email: 'sup@casan.com.br', role: 'supervisor', setor: 'SEPES' },
  tecS:     { uid: 'u_tecS', email: 'tec@casan.com.br', role: 'tecnico', setor: 'SEPES' },
  tecS2:    { uid: 'u_tecS2', email: 'tec2@casan.com.br', role: 'tecnico', setor: 'SEPES' },
  adminN:   { uid: 'u_adminN', email: 'adminN@casan.com.br', role: 'admin', setor: 'SEPEN' },
  pend:     { uid: 'u_pend', email: 'pend@gmail.com', role: 'pendente', setor: 'SEPES' },
  // Fase 3 do multi-setor (16/12/2026): Sheila também é DIPEO; pendente de outro setor
  sheila:   { uid: 'u_sheila', email: 'skusterko@casan.com.br', role: 'admin', setor: 'SEPES' },
  pendN:    { uid: 'u_pendN', email: 'pendn@casan.com.br', role: 'pendente', setor: 'SEPEN' },
  // Etapa 3: supervisores com permissões gravadas
  supCIA:   { uid: 'u_supCIA', email: 'supcia@casan.com.br', role: 'supervisor', setor: 'SEPES',
              permissoes: { todoSetor: false, regionais: [], cidades: ['CIA'], chaves: { programaBase: true, dmc: false, macro: false, setorizacao: false } } },
  supNada:  { uid: 'u_supNada', email: 'supnada@casan.com.br', role: 'supervisor', setor: 'SEPES',
              permissoes: { todoSetor: false, regionais: [], cidades: ['CIA'], chaves: { programaBase: false, dmc: false, macro: false, setorizacao: false } } },
  supAMSE:  { uid: 'u_supAMSE', email: 'supamse@casan.com.br', role: 'supervisor', setor: 'SEPES',
              permissoes: { todoSetor: false, regionais: ['AMSE'], cidades: [], chaves: { programaBase: true, dmc: true, macro: false, setorizacao: false } } },
  supDMC:   { uid: 'u_supDMC', email: 'supdmc@casan.com.br', role: 'supervisor', setor: 'SEPES',
              permissoes: { todoSetor: false, regionais: [], cidades: ['CIA'], chaves: { programaBase: false, dmc: true, macro: false, setorizacao: false } } },
  supTodo:  { uid: 'u_supTodo', email: 'suptodo@casan.com.br', role: 'supervisor', setor: 'SEPES',
              permissoes: { todoSetor: true, regionais: [], cidades: [], chaves: { programaBase: true, dmc: false, macro: false, setorizacao: false } } },
};
const db = (p) => env.authenticatedContext(p.uid, { email: p.email, email_verified: true }).firestore();
const estranho = () => env.authenticatedContext('u_novo', { email: 'novo@gmail.com', email_verified: true }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

async function semear() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    for (const p of Object.values(PERFIS)) await setDoc(doc(f, 'usuarios', p.uid), { nome: p.uid, email: p.email, role: p.role, setor: p.setor, cidade: '', equipe: '', ...(p.permissoes ? { permissoes: p.permissoes } : {}) });
    await setDoc(doc(f, 'meta', 'contadores'), { inicializado: true });
    await setDoc(doc(f, 'meta', 'sequencias'), { CIA: 20, ICA: 7 });
    await setDoc(doc(f, 'meta', 'config_SEPES'), { org: 'CASAN' });
    await setDoc(doc(f, 'meta', 'config_SEPEN'), { org: 'CASAN' });
    await setDoc(doc(f, 'meta', 'migracaoSetores'), { concluida: true });
    await setDoc(doc(f, 'cidades', 'CIA'), { nome: 'Criciúma', setor: 'SEPES', regional: 'AGSU', dmcs: [{ nome: 'Centro' }] });
    await setDoc(doc(f, 'cidades', 'BNO'), { nome: 'Braço do Norte', setor: 'SEPES', regional: 'AMSE', dmcs: [] });
    const agoraMs = Date.now();
    await setDoc(doc(f, 'leaks', 'CIA-X'), { id: 'CIA-X', setor: 'SEPES', cidade: 'CIA', tipo: 'Ramal', dmc: 'Centro', criadoPor: 'u_tecS', editavelAte: 0 });
    await setDoc(doc(f, 'leaks', 'BNO-X'), { id: 'BNO-X', setor: 'SEPES', cidade: 'BNO', tipo: 'Ramal', dmc: 'A', criadoPor: 'u_tecS', editavelAte: 0 });
    await setDoc(doc(f, 'leaks', 'BNO-MEU'), { id: 'BNO-MEU', setor: 'SEPES', cidade: 'BNO', tipo: 'Ramal', criadoPor: 'u_supNada', editavelAte: agoraMs + 3600e3 });
    await setDoc(doc(f, 'camadas', 'camCIA'), { nome: 'dmc cia', tipo: 'dmc', cidade: 'CIA', setor: 'SEPES', validada: false, criadoPor: 'u_tecS' });
    await setDoc(doc(f, 'camadas', 'camBNO'), { nome: 'dmc bno', tipo: 'dmc', cidade: 'BNO', setor: 'SEPES', validada: false, criadoPor: 'u_tecS' });
    await setDoc(doc(f, 'camadas', 'redeCIA'), { nome: 'rede cia', tipo: 'redes', cidade: 'CIA', setor: 'SEPES', validada: false, criadoPor: 'u_tecS' });
    await setDoc(doc(f, 'camadas', 'camMinha'), { nome: 'minha', tipo: 'dmc', cidade: 'BNO', setor: 'SEPES', validada: false, criadoPor: 'u_supNada' });
    await setDoc(doc(f, 'campanhas', 'progCIA'), { setor: 'SEPES', programada: true, cidade: 'CIA', status: 'pendente', participantes: [], execucoesIds: [] });
    await setDoc(doc(f, 'campanhas', 'progBNO'), { setor: 'SEPES', programada: true, cidade: 'BNO', status: 'pendente', participantes: [], execucoesIds: [] });
    await setDoc(doc(f, 'campanhas', 'execBNO'), { setor: 'SEPES', cidade: 'BNO', usuarioUid: 'u_tecS', ativa: true });
    await setDoc(doc(f, 'leaks', 'CIA-EQ1-VAZ001'), { id: 'CIA-EQ1-VAZ001', setor: 'SEPES', tipo: null, pendenteComplementacao: true, criadoPor: 'u_tecS', editavelAte: 0 });
    await setDoc(doc(f, 'leaks', 'CIA-EQ1-VAZ002'), { id: 'CIA-EQ1-VAZ002', setor: 'SEPES', tipo: 'Ramal', pendenteComplementacao: false, criadoPor: 'u_tecS', editavelAte: Date.now() + 3600e3 });
    await setDoc(doc(f, 'leaks', 'CIA-EQ1-VAZ003'), { id: 'CIA-EQ1-VAZ003', setor: 'SEPES', tipo: 'Rede', pendenteComplementacao: false, criadoPor: 'u_tecS', editavelAte: 0 });
    await setDoc(doc(f, 'camadas', 'cam1'), { nome: 'rede', setor: 'SEPES', validada: false, criadoPor: 'u_tecS' });
    await setDoc(doc(f, 'campanhas', 'camp1'), { setor: 'SEPES', usuarioUid: 'u_tecS', ativa: true, pontosStr: '[]' });
    await setDoc(doc(f, 'campanhas', 'prog1'), { setor: 'SEPES', programada: true, usuarioUid: null });
    await setDoc(doc(f, 'macros', 'm1'), { setor: 'SEPES', nome: 'ICR252' });
    await setDoc(doc(f, 'setorizacao', 's1'), { setor: 'SEPES' });
    // Fase 3: um documento do SEPEN em cada coleção isolada por setor
    await setDoc(doc(f, 'cidades', 'NVE'), { nome: 'Nova Veneza', setor: 'SEPEN', regional: 'X', dmcs: [] });
    await setDoc(doc(f, 'equipes', 'eqN'), { nome: 'EQ1', setor: 'SEPEN' });
    await setDoc(doc(f, 'leaks', 'NVE-1'), { id: 'NVE-1', setor: 'SEPEN', cidade: 'NVE', tipo: 'Ramal', criadoPor: 'u_adminN', editavelAte: 0 });
    await setDoc(doc(f, 'camadas', 'camN'), { nome: 'dmc nve', tipo: 'dmc', cidade: 'NVE', setor: 'SEPEN', validada: false, criadoPor: 'u_adminN' });
    await setDoc(doc(f, 'tiposVazamento', 'tN'), { nome: 'Ramal', setor: 'SEPEN' });
    await setDoc(doc(f, 'servicos', 'svN'), { nome: 'Troca', setor: 'SEPEN' });
    await setDoc(doc(f, 'geofones', 'gN'), { nome: 'G1', setor: 'SEPEN' });
    await setDoc(doc(f, 'campanhas', 'campN'), { setor: 'SEPEN', cidade: 'NVE', usuarioUid: 'u_adminN', ativa: true });
  });
}

let ok = 0, falhas = [];
async function caso(nome, deve, fn) {
  try { await (deve ? assertSucceeds(fn()) : assertFails(fn())); ok++; }
  catch (e) { falhas.push(nome + ' — esperado ' + (deve ? 'PERMITIR' : 'BLOQUEAR') + ': ' + (e.message || e).split('\n')[0]); }
}
const S = true, N = false;

await semear();
const { dipeo, adminS, supS, tecS, tecS2, adminN, pend, supCIA, supNada, supAMSE, supDMC, supTodo, sheila, pendN } = PERFIS;

// ---------- USUÁRIOS ----------
// Primeiro login (como o app cria hoje)
const novoDoc = { nome: 'Novo', email: 'novo@gmail.com', foto: '', role: 'pendente', setor: 'SEPES', cidade: '', equipe: '', criadoEm: serverTimestamp() };
await caso('primeiro login: ler o próprio doc inexistente', S, () => getDoc(doc(estranho(), 'usuarios', 'u_novo')));
await caso('primeiro login: ler meta/contadores (app antigo)', S, () => getDoc(doc(estranho(), 'meta', 'contadores')));
await caso('primeiro login: criar como admin', N, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), { ...novoDoc, role: 'admin' }));
// Fase 3: "Setor desejado" é escolha livre entre os 4 setores (antes só SEPES)
const novoCtx = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true }).firestore();
await caso('F3 primeiro login: criar pendente no SEPEN', S, () => setDoc(doc(novoCtx('u_n1', 'n1@casan.com.br'), 'usuarios', 'u_n1'), { ...novoDoc, email: 'n1@casan.com.br', setor: 'SEPEN' }));
await caso('F3 primeiro login: criar pendente no SEPEM', S, () => setDoc(doc(novoCtx('u_n2', 'n2@casan.com.br'), 'usuarios', 'u_n2'), { ...novoDoc, email: 'n2@casan.com.br', setor: 'SEPEM' }));
await caso('F3 primeiro login: criar pendente no SEPEO', S, () => setDoc(doc(novoCtx('u_n3', 'n3@casan.com.br'), 'usuarios', 'u_n3'), { ...novoDoc, email: 'n3@casan.com.br', setor: 'SEPEO' }));
await caso('F3 primeiro login: setor inválido (SEPEX)', N, () => setDoc(doc(novoCtx('u_n8', 'n8@casan.com.br'), 'usuarios', 'u_n8'), { ...novoDoc, email: 'n8@casan.com.br', setor: 'SEPEX' }));
await caso('F3 primeiro login: sem setor', N, () => setDoc(doc(novoCtx('u_n8', 'n8@casan.com.br'), 'usuarios', 'u_n8'), { ...novoDoc, email: 'n8@casan.com.br', setor: null }));
await caso('F3 primeiro login: no SEPEN mas já como admin', N, () => setDoc(doc(novoCtx('u_n8', 'n8@casan.com.br'), 'usuarios', 'u_n8'), { ...novoDoc, email: 'n8@casan.com.br', setor: 'SEPEN', role: 'admin' }));
await caso('primeiro login: criar com e-mail de outro', N, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), { ...novoDoc, email: 'lourencopz@gmail.com' }));
await caso('primeiro login: criar doc de outra pessoa', N, () => setDoc(doc(estranho(), 'usuarios', 'u_outro'), novoDoc));
// Fase 4 (17/12/2026): cadastro NOVO só com e-mail @casan.com.br ou a conta pessoal da
// DIPEO. `estranho()` usa novo@gmail.com de propósito (testava o fluxo antes da Fase 4) —
// agora esse mesmo cadastro passa a ser NEGADO; o "normal" vira o de e-mail @casan.
await caso('F4 primeiro login: criar pendente com e-mail fora de @casan (antes era permitido)', N, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), novoDoc));
await caso('F4 primeiro login: criar pendente com @casan.com.br (normal)', S, () => setDoc(doc(novoCtx('u_n4', 'n4@casan.com.br'), 'usuarios', 'u_n4'), { ...novoDoc, email: 'n4@casan.com.br' }));
await caso('F4 primeiro login: @CASAN.COM.BR maiúsculo também vale', S, () => setDoc(doc(novoCtx('u_n5', 'N5@CASAN.COM.BR'), 'usuarios', 'u_n5'), { ...novoDoc, email: 'N5@CASAN.COM.BR' }));
await caso('F4 primeiro login: conta pessoal da DIPEO pode criar cadastro novo', S, () => setDoc(doc(novoCtx('u_dipeo_novo', 'lourencopz@gmail.com'), 'usuarios', 'u_dipeo_novo'), { ...novoDoc, email: 'lourencopz@gmail.com' }));
await caso('F4 primeiro login: outro domínio qualquer continua negado', N, () => setDoc(doc(novoCtx('u_n6', 'fulano@hotmail.com'), 'usuarios', 'u_n6'), { ...novoDoc, email: 'fulano@hotmail.com' }));
await caso('F4 primeiro login: domínio parecido mas falso (casan.com.br.evil.com) negado', N, () => setDoc(doc(novoCtx('u_n7', 'fulano@casan.com.br.evil.com'), 'usuarios', 'u_n7'), { ...novoDoc, email: 'fulano@casan.com.br.evil.com' }));
await caso('pendente: se promover a admin', N, () => setDoc(doc(db(pend), 'usuarios', pend.uid), { role: 'admin' }, { merge: true }));
await caso('técnico: se promover a admin', N, () => setDoc(doc(db(tecS), 'usuarios', tecS.uid), { role: 'admin' }, { merge: true }));
await caso('técnico: mudar o próprio setor', N, () => setDoc(doc(db(tecS), 'usuarios', tecS.uid), { setor: 'SEPEN' }, { merge: true }));
await caso('técnico: ler o próprio doc', S, () => getDoc(doc(db(tecS), 'usuarios', tecS.uid)));
await caso('técnico: ler doc de colega', N, () => getDoc(doc(db(tecS), 'usuarios', tecS2.uid)));
await caso('técnico: aprovar colega', N, () => setDoc(doc(db(tecS), 'usuarios', pend.uid), { role: 'tecnico' }, { merge: true }));
await caso('admin: listar usuários do setor', S, () => getDocs(query(collection(db(adminS), 'usuarios'), where('setor', '==', 'SEPES'))));
await caso('admin: aprovar pendente', S, () => setDoc(doc(db(adminS), 'usuarios', pend.uid), { role: 'tecnico' }, { merge: true }));
await caso('admin: mudar cidade', S, () => setDoc(doc(db(adminS), 'usuarios', tecS.uid), { cidade: 'CIA' }, { merge: true }));
await caso('admin: mudar equipe', S, () => setDoc(doc(db(adminS), 'usuarios', tecS.uid), { equipe: 'EQ1' }, { merge: true }));
await caso('admin: mudar cor da campanha', S, () => setDoc(doc(db(adminS), 'usuarios', tecS.uid), { corCampanha: '#ff0000' }, { merge: true }));
await caso('admin: escopo do Editor DMC', S, () => setDoc(doc(db(adminS), 'usuarios', supS.uid), { escopoEditorDMC: { cidades: ['CIA'] } }, { merge: true }));
// Permissões do supervisor (etapa 1, 09/12/2026)
const permX = { todoSetor: false, regionais: [], cidades: ['ICA'], chaves: { programaBase: true, dmc: true, macro: false, setorizacao: false }, atualizadoEm: 'x', atualizadoPor: 'admin@casan.com.br' };
await caso('admin: gravar permissões de supervisor', S, () => setDoc(doc(db(adminS), 'usuarios', supS.uid), { permissoes: permX, escopoEditorDMC: { regionais: [], cidades: ['ICA'] } }, { merge: true }));
await caso('admin: mudar permissões de novo (todo o setor)', S, () => setDoc(doc(db(adminS), 'usuarios', supS.uid), { permissoes: { ...permX, todoSetor: true, cidades: [] } }, { merge: true }));
await caso('supervisor: mudar as próprias permissões', N, () => setDoc(doc(db(supS), 'usuarios', supS.uid), { permissoes: { ...permX, chaves: { macro: true } } }, { merge: true }));
await caso('técnico: se dar permissões', N, () => setDoc(doc(db(tecS), 'usuarios', tecS.uid), { permissoes: permX }, { merge: true }));
await caso('admin SEPEN: permissões de supervisor SEPES', N, () => setDoc(doc(db(adminN), 'usuarios', supS.uid), { permissoes: permX }, { merge: true }));
await caso('DIPEO: gravar permissões (migração)', S, () => setDoc(doc(db(dipeo), 'usuarios', supS.uid), { permissoes: permX }, { merge: true }));
await caso('admin: permissões + mudar setor junto', N, () => setDoc(doc(db(adminS), 'usuarios', supS.uid), { permissoes: permX, setor: 'SEPEN' }, { merge: true }));
// Situação dos módulos (meta/modulos)
const modX = { macromedicao: { situacao: 'dev', testadores: [] }, setorizacao: { situacao: 'dev', testadores: ['sup@casan.com.br'] } };
await caso('DIPEO: gravar situação dos módulos', S, () => setDoc(doc(db(dipeo), 'meta', 'modulos'), modX));
await caso('admin: gravar situação dos módulos', N, () => setDoc(doc(db(adminS), 'meta', 'modulos'), { ...modX, macromedicao: { situacao: 'liberado' } }));
await caso('supervisor: gravar situação dos módulos', N, () => setDoc(doc(db(supS), 'meta', 'modulos'), modX));
await caso('técnico: ler situação dos módulos', S, () => getDoc(doc(db(tecS), 'meta', 'modulos')));
await caso('supervisor: ler situação dos módulos', S, () => getDoc(doc(db(supS), 'meta', 'modulos')));
await caso('pendente (conta sem cadastro): ler situação dos módulos', N, () => getDoc(doc(env.authenticatedContext('u_semcadastro', { email: 'x@gmail.com', email_verified: true }).firestore(), 'meta', 'modulos')));
await caso('admin: promover a supervisor', S, () => setDoc(doc(db(adminS), 'usuarios', tecS2.uid), { role: 'supervisor' }, { merge: true }));
await caso('admin: papel inventado', N, () => setDoc(doc(db(adminS), 'usuarios', tecS2.uid), { role: 'dono' }, { merge: true }));
await caso('admin: mudar setor de usuário', N, () => setDoc(doc(db(adminS), 'usuarios', tecS2.uid), { setor: 'SEPEN' }, { merge: true }));
await caso('admin: mudar e-mail de usuário', N, () => setDoc(doc(db(adminS), 'usuarios', tecS2.uid), { email: 'x@x.com' }, { merge: true }));
await caso('admin SEPEN: ler usuário SEPES', N, () => getDoc(doc(db(adminN), 'usuarios', tecS.uid)));
await caso('admin SEPEN: editar usuário SEPES', N, () => setDoc(doc(db(adminN), 'usuarios', tecS.uid), { role: 'admin' }, { merge: true }));
await caso('DIPEO: mudar setor de usuário', S, () => setDoc(doc(db(dipeo), 'usuarios', tecS2.uid), { setor: 'SEPEN' }, { merge: true }));
await caso('DIPEO: ler usuário de outro setor', S, () => getDoc(doc(db(dipeo), 'usuarios', adminN.uid)));
await caso('não logado: ler usuário', N, () => getDoc(doc(anonimo(), 'usuarios', tecS.uid)));
await caso('e-mail DIPEO não verificado: mudar setor', N, () => setDoc(doc(env.authenticatedContext('u_falso', { email: 'lourencopz@gmail.com', email_verified: false }).firestore(), 'usuarios', tecS.uid), { setor: 'SEPEN' }, { merge: true }));

await semear();
// ---------- META ----------
await caso('técnico: ler sequencias', S, () => getDoc(doc(db(tecS), 'meta', 'sequencias')));
await caso('técnico: ler config do setor', S, () => getDoc(doc(db(tecS), 'meta', 'config_SEPES')));
await caso('pendente: ler config', N, () => getDoc(doc(db(pend), 'meta', 'config_SEPES')));
await caso('técnico: avançar sequência (registrar ponto)', S, () => setDoc(doc(db(tecS), 'meta', 'sequencias'), { CIA: 21 }, { merge: true }));
await caso('técnico: primeira sequência de cidade nova', S, () => setDoc(doc(db(tecS), 'meta', 'sequencias'), { FQA: 1 }, { merge: true }));
await caso('técnico: apagar sequências (sem merge)', N, () => setDoc(doc(db(tecS), 'meta', 'sequencias'), { CIA: 22 }));
await caso('técnico: apagar o documento sequencias', N, () => deleteDoc(doc(db(tecS), 'meta', 'sequencias')));
await caso('pendente: gravar sequencias', N, () => setDoc(doc(db(pend), 'meta', 'sequencias'), { CIA: 99 }, { merge: true }));
await caso('conta estranha: gravar sequencias', N, () => setDoc(doc(estranho(), 'meta', 'sequencias'), { CIA: 99 }, { merge: true }));
await caso('admin: zerar prefixo de cidade nova', S, () => setDoc(doc(db(adminS), 'meta', 'sequencias'), { NOVA: 0 }, { merge: true }));
await caso('técnico: gravar config', N, () => setDoc(doc(db(tecS), 'meta', 'config_SEPES'), { camposPopup: [] }, { merge: true }));
await caso('supervisor: gravar config', N, () => setDoc(doc(db(supS), 'meta', 'config_SEPES'), { camposPopup: [] }, { merge: true }));
await caso('admin: gravar config do setor', S, () => setDoc(doc(db(adminS), 'meta', 'config_SEPES'), { camposPopup: ['a'] }, { merge: true }));
await caso('admin SEPES: gravar config do SEPEN', N, () => setDoc(doc(db(adminS), 'meta', 'config_SEPEN'), { x: 1 }, { merge: true }));
await caso('admin SEPEN: gravar config do SEPEN', S, () => setDoc(doc(db(adminN), 'meta', 'config_SEPEN'), { x: 1 }, { merge: true }));
await caso('admin: gravar migracaoSetores', N, () => setDoc(doc(db(adminS), 'meta', 'migracaoSetores'), { concluida: false }));
await caso('admin: gravar contadores', N, () => setDoc(doc(db(adminS), 'meta', 'contadores'), { x: 1 }));
await caso('DIPEO: gravar migracaoSetores', S, () => setDoc(doc(db(dipeo), 'meta', 'migracaoSetores'), { concluida: true }));
await caso('conta estranha: apagar contadores', N, () => deleteDoc(doc(estranho(), 'meta', 'contadores')));

await semear();
// ---------- VAZAMENTOS (fluxo do app) ----------
await caso('técnico: ler ID livre (gerar número)', S, () => getDoc(doc(db(tecS), 'leaks', 'CIA-EQ1-VAZ021')));
await caso('técnico: criar ponto rápido', S, () => setDoc(doc(db(tecS), 'leaks', 'CIA-EQ1-VAZ021'), { id: 'CIA-EQ1-VAZ021', setor: 'SEPES', tipo: null, pendenteComplementacao: true, criadoPor: tecS.uid, editavelAte: Date.now() + 864e5, criadoEm: serverTimestamp() }));
await caso('técnico: criar ponto em outro setor', N, () => setDoc(doc(db(tecS), 'leaks', 'X-1'), { setor: 'SEPEN', criadoPor: tecS.uid }));
await caso('colega: completar ponto pendente', S, () => setDoc(doc(db(tecS2), 'leaks', 'CIA-EQ1-VAZ001'), { tipo: 'Ramal', pendenteComplementacao: false, fotosUrls: arrayUnion('u') }, { merge: true }));
await caso('autor: editar dentro de 24 h', S, () => setDoc(doc(db(tecS), 'leaks', 'CIA-EQ1-VAZ002'), { desc: 'x' }, { merge: true }));
await caso('colega: editar ponto completo alheio', N, () => setDoc(doc(db(tecS2), 'leaks', 'CIA-EQ1-VAZ002'), { desc: 'texto do colega' }, { merge: true }));
await caso('colega: mudar tipo de ponto completo alheio', N, () => setDoc(doc(db(tecS2), 'leaks', 'CIA-EQ1-VAZ002'), { tipo: 'Rede', osAberta: true }, { merge: true }));
await caso('colega: marcar AS/consertado', S, () => setDoc(doc(db(tecS2), 'leaks', 'CIA-EQ1-VAZ003'), { osAberta: true, osNumero: '123', consertado: true }, { merge: true }));
await caso('supervisor: editar qualquer ponto', S, () => setDoc(doc(db(supS), 'leaks', 'CIA-EQ1-VAZ003'), { desc: 'y' }, { merge: true }));
await caso('supervisor: mover ponto para outro setor', N, () => setDoc(doc(db(supS), 'leaks', 'CIA-EQ1-VAZ003'), { setor: 'SEPEN' }, { merge: true }));
await caso('técnico: mover ponto pendente p/ outro setor', N, () => setDoc(doc(db(tecS2), 'leaks', 'CIA-EQ1-VAZ001'), { setor: 'SEPEN' }, { merge: true }));
await caso('admin: regravar ponto inteiro (sem merge, com setor)', S, () => setDoc(doc(db(adminS), 'leaks', 'CIA-EQ1-VAZ003'), { id: 'CIA-EQ1-VAZ003', setor: 'SEPES', tipo: 'Rede', cancelado: true, criadoPor: 'u_tecS', editavelAte: 0 }));
await caso('admin: apagar ponto', S, () => deleteDoc(doc(db(adminS), 'leaks', 'CIA-EQ1-VAZ003')));
await caso('colega: apagar ponto completo alheio', N, () => deleteDoc(doc(db(tecS2), 'leaks', 'CIA-EQ1-VAZ002')));
await caso('técnico: listar pontos do setor', S, () => getDocs(query(collection(db(tecS), 'leaks'), where('setor', '==', 'SEPES'))));
await caso('admin SEPEN: ler ponto SEPES', N, () => getDoc(doc(db(adminN), 'leaks', 'CIA-EQ1-VAZ001')));
await caso('pendente: ler ID livre', N, () => getDoc(doc(db(pend), 'leaks', 'CIA-EQ1-VAZ099')));

// ---------- CAMADAS / CAMPANHAS ----------
await caso('técnico: criar camada', S, () => setDoc(doc(db(tecS), 'camadas', 'cam2'), { nome: 'x', setor: 'SEPES', validada: false, criadoPor: tecS.uid }));
await caso('autor: remover camada não validada', S, () => setDoc(doc(db(tecS), 'camadas', 'cam1'), { removida: true }, { merge: true }));
await caso('supervisor: validar camada', S, () => setDoc(doc(db(supS), 'camadas', 'cam1'), { validada: true }, { merge: true }));
await caso('supervisor: mover camada de setor', N, () => setDoc(doc(db(supS), 'camadas', 'cam1'), { setor: 'SEPEN' }, { merge: true }));
await caso('técnico: iniciar campanha', S, () => setDoc(doc(db(tecS), 'campanhas', 'camp2'), { setor: 'SEPES', usuarioUid: tecS.uid, ativa: true, pontosStr: '[]' }));
await caso('técnico: checkpoint da campanha', S, () => setDoc(doc(db(tecS), 'campanhas', 'camp1'), { pontosStr: '[[1,2]]', atualizadoEm: serverTimestamp() }, { merge: true }));
await caso('colega: mexer na campanha alheia', N, () => setDoc(doc(db(tecS2), 'campanhas', 'camp1'), { ativa: false }, { merge: true }));
await caso('técnico: iniciar campanha programada', S, () => setDoc(doc(db(tecS2), 'campanhas', 'prog1'), { status: 'em_andamento', execucoesIds: ['x1'], participantes: [{ uid: tecS2.uid }] }, { merge: true }));
await caso('técnico: mover campanha de setor', N, () => setDoc(doc(db(tecS), 'campanhas', 'camp1'), { setor: 'SEPEN' }, { merge: true }));
await caso('admin: encerrar campanha presa', S, () => setDoc(doc(db(adminS), 'campanhas', 'camp1'), { ativa: false }, { merge: true }));

// ---------- CIDADES / MACRO / SETORIZAÇÃO (não mudaram — conferência) ----------
await caso('técnico: ler cidade', S, () => getDoc(doc(db(tecS), 'cidades', 'CIA')));
await caso('admin: editar cidade', S, () => setDoc(doc(db(adminS), 'cidades', 'CIA'), { nome: 'Criciúma' }, { merge: true }));
await caso('supervisor: ler macro', S, () => getDoc(doc(db(supS), 'macros', 'm1')));
await caso('técnico: ler macro', N, () => getDoc(doc(db(tecS), 'macros', 'm1')));
await caso('admin: ler setorização inexistente', S, () => getDoc(doc(db(adminS), 'setorizacao', 'nao-existe')));

// ---------- ETAPA 3: permissões por cidade ----------
await semear();
const mud = (x) => ({ obs: 'mudou ' + x });
// pontos completos de outra pessoa
await caso('E3 supCIA: editar ponto de outro em CIA', S, () => setDoc(doc(db(supCIA), 'leaks', 'CIA-X'), mud(1), { merge: true }));
await caso('E3 supCIA: editar ponto de outro em BNO', N, () => setDoc(doc(db(supCIA), 'leaks', 'BNO-X'), mud(2), { merge: true }));
await caso('E3 supCIA: levar ponto de CIA para BNO', N, () => setDoc(doc(db(supCIA), 'leaks', 'CIA-X'), { cidade: 'BNO' }, { merge: true }));
await caso('E3 supNada: editar ponto de outro em CIA', N, () => setDoc(doc(db(supNada), 'leaks', 'CIA-X'), mud(3), { merge: true }));
await caso('E3 supNada: editar o próprio ponto em 24h (fora das cidades)', S, () => setDoc(doc(db(supNada), 'leaks', 'BNO-MEU'), mud(4), { merge: true }));
await caso('E3 supNada: marcar consertado em BNO (piso)', S, () => setDoc(doc(db(supNada), 'leaks', 'BNO-X'), { consertado: true }, { merge: true }));
await caso('E3 supAMSE (regional): editar ponto em BNO', S, () => setDoc(doc(db(supAMSE), 'leaks', 'BNO-X'), mud(5), { merge: true }));
await caso('E3 supAMSE (regional): editar ponto em CIA', N, () => setDoc(doc(db(supAMSE), 'leaks', 'CIA-X'), mud(6), { merge: true }));
await caso('E3 supTodo: editar ponto em BNO', S, () => setDoc(doc(db(supTodo), 'leaks', 'BNO-X'), mud(7), { merge: true }));
await caso('E3 supS (sem permissões gravadas): editar ponto (como antes)', S, () => setDoc(doc(db(supS), 'leaks', 'BNO-X'), mud(8), { merge: true }));
await caso('E3 supDMC: renomear DMC no ponto de CIA (só campo dmc)', S, () => setDoc(doc(db(supDMC), 'leaks', 'CIA-X'), { dmc: 'Centro 2' }, { merge: true }));
await caso('E3 supDMC: mudar outro campo do ponto de CIA', N, () => setDoc(doc(db(supDMC), 'leaks', 'CIA-X'), mud(9), { merge: true }));
await caso('E3 supDMC: renomear DMC no ponto de BNO', N, () => setDoc(doc(db(supDMC), 'leaks', 'BNO-X'), { dmc: 'B' }, { merge: true }));
await caso('E3 técnico: editar ponto completo de outro', N, () => setDoc(doc(db(tecS2), 'leaks', 'CIA-X'), mud(10), { merge: true }));
await caso('E3 admin: editar ponto em BNO', S, () => setDoc(doc(db(adminS), 'leaks', 'BNO-X'), mud(11), { merge: true }));
// camadas
await caso('E3 supCIA: validar camada de CIA', S, () => setDoc(doc(db(supCIA), 'camadas', 'camCIA'), { validada: true }, { merge: true }));
await caso('E3 supCIA: validar camada de BNO', N, () => setDoc(doc(db(supCIA), 'camadas', 'camBNO'), { validada: true }, { merge: true }));
await caso('E3 supCIA: remover rede de CIA', S, () => setDoc(doc(db(supCIA), 'camadas', 'redeCIA'), { removida: true }, { merge: true }));
await caso('E3 supDMC: validar camada DMC de CIA (chave DMC)', S, () => setDoc(doc(db(supDMC), 'camadas', 'camCIA'), { validada: true }, { merge: true }));
await caso('E3 supDMC: validar camada DMC de BNO', N, () => setDoc(doc(db(supDMC), 'camadas', 'camBNO'), { validada: true }, { merge: true }));
await caso('E3 supDMC: validar REDE de CIA (DMC não vale p/ rede)', N, () => setDoc(doc(db(supDMC), 'camadas', 'redeCIA'), { validada: true }, { merge: true }));
await caso('E3 supNada: renomear camada de CIA', N, () => setDoc(doc(db(supNada), 'camadas', 'camCIA'), { nome: 'outro nome' }, { merge: true }));
await caso('E3 supNada: remover a própria camada pendente', S, () => setDoc(doc(db(supNada), 'camadas', 'camMinha'), { removida: true }, { merge: true }));
await caso('E3 supNada: auto-validar a própria camada', N, () => setDoc(doc(db(supNada), 'camadas', 'camMinha'), { validada: true }, { merge: true }));
await caso('E3 técnico: completar bbox de camada', S, () => setDoc(doc(db(tecS), 'camadas', 'camBNO'), { bbox: [1, 2, 3, 4] }, { merge: true }));
await caso('E3 supNada: criar camada já validada em CIA', N, () => setDoc(doc(db(supNada), 'camadas', 'novaX'), { nome: 'x', tipo: 'dmc', cidade: 'CIA', setor: 'SEPES', validada: true, criadoPor: supNada.uid }));
await caso('E3 supNada: criar camada pendente em CIA', S, () => setDoc(doc(db(supNada), 'camadas', 'novaY'), { nome: 'y', tipo: 'dmc', cidade: 'CIA', setor: 'SEPES', validada: false, criadoPor: supNada.uid }));
await caso('E3 supDMC: criar DMC já validado em CIA (Editor)', S, () => setDoc(doc(db(supDMC), 'camadas', 'novaZ'), { nome: 'z', tipo: 'dmc', cidade: 'CIA', setor: 'SEPES', validada: true, criadoPor: supDMC.uid }));
await caso('E3 supCIA: criar camada validada em BNO', N, () => setDoc(doc(db(supCIA), 'camadas', 'novaW'), { nome: 'w', tipo: 'redes', cidade: 'BNO', setor: 'SEPES', validada: true, criadoPor: supCIA.uid }));
// campanhas
await caso('E3 supCIA: programar campanha em CIA', S, () => setDoc(doc(db(supCIA), 'campanhas', 'p_novaCIA'), { setor: 'SEPES', programada: true, cidade: 'CIA', status: 'pendente' }));
await caso('E3 supCIA: programar campanha em BNO', N, () => setDoc(doc(db(supCIA), 'campanhas', 'p_novaBNO'), { setor: 'SEPES', programada: true, cidade: 'BNO', status: 'pendente' }));
await caso('E3 supNada: programar campanha em CIA', N, () => setDoc(doc(db(supNada), 'campanhas', 'p_nada'), { setor: 'SEPES', programada: true, cidade: 'CIA', status: 'pendente' }));
await caso('E3 supCIA: remover programada de BNO', N, () => setDoc(doc(db(supCIA), 'campanhas', 'progBNO'), { removida: true }, { merge: true }));
await caso('E3 supCIA: concluir programada de CIA', S, () => setDoc(doc(db(supCIA), 'campanhas', 'progCIA'), { status: 'concluida' }, { merge: true }));
await caso('E3 técnico: aderir a programada (em andamento)', S, () => setDoc(doc(db(tecS2), 'campanhas', 'progBNO'), { status: 'em_andamento', participantes: [{ uid: tecS2.uid }], execucoesIds: ['e1'] }, { merge: true }));
await caso('E3 técnico: concluir programada', N, () => setDoc(doc(db(tecS2), 'campanhas', 'progBNO'), { status: 'concluida' }, { merge: true }));
await caso('E3 técnico: remover programada', N, () => setDoc(doc(db(tecS2), 'campanhas', 'progBNO'), { removida: true }, { merge: true }));
await caso('E3 supCIA: encerrar campanha de outro em BNO', N, () => setDoc(doc(db(supCIA), 'campanhas', 'execBNO'), { ativa: false }, { merge: true }));
await caso('E3 supAMSE: encerrar campanha de outro em BNO', S, () => setDoc(doc(db(supAMSE), 'campanhas', 'execBNO'), { ativa: false }, { merge: true }));
await caso('E3 técnico: iniciar a própria campanha em BNO', S, () => setDoc(doc(db(tecS2), 'campanhas', 'minha_exec'), { setor: 'SEPES', cidade: 'BNO', usuarioUid: tecS2.uid, ativa: true }));
// cadastro da cidade (lista de DMCs)
await caso('E3 supDMC: gravar lista de DMCs de CIA', S, () => setDoc(doc(db(supDMC), 'cidades', 'CIA'), { dmcs: [{ nome: 'Centro' }, { nome: 'Novo' }] }, { merge: true }));
await caso('E3 supDMC: gravar lista de DMCs de BNO', N, () => setDoc(doc(db(supDMC), 'cidades', 'BNO'), { dmcs: [{ nome: 'Novo' }] }, { merge: true }));
await caso('E3 supDMC: mudar nome da cidade', N, () => setDoc(doc(db(supDMC), 'cidades', 'CIA'), { nome: 'Outra' }, { merge: true }));
await caso('E3 supCIA (sem chave DMC): gravar DMCs de CIA', N, () => setDoc(doc(db(supCIA), 'cidades', 'CIA'), { dmcs: [] }, { merge: true }));
await caso('E3 supAMSE (regional): gravar DMCs de BNO', S, () => setDoc(doc(db(supAMSE), 'cidades', 'BNO'), { dmcs: [{ nome: 'X' }] }, { merge: true }));
await caso('E3 técnico: gravar DMCs de CIA', N, () => setDoc(doc(db(tecS), 'cidades', 'CIA'), { dmcs: [] }, { merge: true }));
await caso('E3 admin: editar cidade', S, () => setDoc(doc(db(adminS), 'cidades', 'BNO'), { nome: 'Braço do Norte!' }, { merge: true }));

// ---------- FASE 3 DO MULTI-SETOR: DIPEO observa outros setores (só leitura) ----------
await semear();
const SEPEN_DOCS = [['cidades', 'NVE'], ['equipes', 'eqN'], ['leaks', 'NVE-1'], ['camadas', 'camN'], ['tiposVazamento', 'tN'], ['servicos', 'svN'], ['geofones', 'gN'], ['campanhas', 'campN']];
for (const [quem, p] of [['Lourenço', dipeo], ['Sheila', sheila]]) {
  for (const [col, id] of SEPEN_DOCS) await caso(`F3 DIPEO ${quem}: ler ${col} do SEPEN`, S, () => getDoc(doc(db(p), col, id)));
  await caso(`F3 DIPEO ${quem}: listar pontos do SEPEN`, S, () => getDocs(query(collection(db(p), 'leaks'), where('setor', '==', 'SEPEN'))));
  await caso(`F3 DIPEO ${quem}: listar cidades do SEPEN`, S, () => getDocs(query(collection(db(p), 'cidades'), where('setor', '==', 'SEPEN'))));
  await caso(`F3 DIPEO ${quem}: listar usuários do SEPEN`, S, () => getDocs(query(collection(db(p), 'usuarios'), where('setor', '==', 'SEPEN'))));
  await caso(`F3 DIPEO ${quem}: ler ID livre (ponto inexistente)`, S, () => getDoc(doc(db(p), 'leaks', 'NVE-EQ1-VAZ999')));
}
// Só observa: escrita fora do próprio setor continua bloqueada
await caso('F3 DIPEO Lourenço: editar cidade do SEPEN', N, () => setDoc(doc(db(dipeo), 'cidades', 'NVE'), { nome: 'Outra' }, { merge: true }));
await caso('F3 DIPEO Sheila: editar cidade do SEPEN', N, () => setDoc(doc(db(sheila), 'cidades', 'NVE'), { nome: 'Outra' }, { merge: true }));
await caso('F3 DIPEO Lourenço: criar ponto no SEPEN', N, () => setDoc(doc(db(dipeo), 'leaks', 'NVE-2'), { id: 'NVE-2', setor: 'SEPEN', cidade: 'NVE', tipo: 'Ramal', criadoPor: dipeo.uid, editavelAte: 0 }));
await caso('F3 DIPEO Sheila: criar ponto no SEPEN', N, () => setDoc(doc(db(sheila), 'leaks', 'NVE-3'), { id: 'NVE-3', setor: 'SEPEN', cidade: 'NVE', tipo: 'Ramal', criadoPor: sheila.uid, editavelAte: 0 }));
await caso('F3 DIPEO Lourenço: editar ponto do SEPEN', N, () => setDoc(doc(db(dipeo), 'leaks', 'NVE-1'), { obs: 'mudou' }, { merge: true }));
await caso('F3 DIPEO Lourenço: apagar ponto do SEPEN', N, () => deleteDoc(doc(db(dipeo), 'leaks', 'NVE-1')));
await caso('F3 DIPEO Sheila: validar camada do SEPEN', N, () => setDoc(doc(db(sheila), 'camadas', 'camN'), { validada: true }, { merge: true }));
await caso('F3 DIPEO Lourenço: encerrar campanha do SEPEN', N, () => setDoc(doc(db(dipeo), 'campanhas', 'campN'), { ativa: false }, { merge: true }));
await caso('F3 DIPEO Lourenço: criar equipe no SEPEN', N, () => setDoc(doc(db(dipeo), 'equipes', 'eqN2'), { nome: 'EQ2', setor: 'SEPEN' }));
// Bootstrap do setor novo: DIPEO promove o primeiro cadastro a admin
await caso('F3 DIPEO Sheila: ler pendente do SEPEN', S, () => getDoc(doc(db(sheila), 'usuarios', pendN.uid)));
await caso('F3 DIPEO Sheila: promover pendente do SEPEN a admin', S, () => setDoc(doc(db(sheila), 'usuarios', pendN.uid), { role: 'admin' }, { merge: true }));
await caso('F3 novo admin SEPEN: ler cidade do SEPEN', S, () => getDoc(doc(db(pendN), 'cidades', 'NVE')));
await caso('F3 novo admin SEPEN: ler cidade do SEPES', N, () => getDoc(doc(db(pendN), 'cidades', 'CIA')));
// Dentro do próprio setor a DIPEO continua admin normal
await caso('F3 DIPEO Sheila: editar cidade do SEPES (próprio setor)', S, () => setDoc(doc(db(sheila), 'cidades', 'CIA'), { nome: 'Criciúma (S)' }, { merge: true }));
await caso('F3 DIPEO Sheila: gravar situação dos módulos', S, () => setDoc(doc(db(sheila), 'meta', 'modulos'), { macromedicao: { situacao: 'dev', testadores: [] } }));
// Ninguém mais ganhou leitura entre setores
await caso('F3 admin SEPES: ler cidade do SEPEN', N, () => getDoc(doc(db(adminS), 'cidades', 'NVE')));
await caso('F3 técnico SEPES: ler ponto do SEPEN', N, () => getDoc(doc(db(tecS), 'leaks', 'NVE-1')));
await caso('F3 supervisor SEPES: ler campanha do SEPEN', N, () => getDoc(doc(db(supS), 'campanhas', 'campN')));
await caso('F3 admin SEPEN: ler ponto do SEPES', N, () => getDoc(doc(db(adminN), 'leaks', 'CIA-X')));
await caso('F3 admin SEPEN: ler cidade do SEPEN (próprio)', S, () => getDoc(doc(db(adminN), 'cidades', 'NVE')));
await caso('F3 e-mail Sheila NÃO verificado: ler cidade do SEPEN', N, () => getDoc(doc(env.authenticatedContext('u_sheila', { email: 'skusterko@casan.com.br', email_verified: false }).firestore(), 'cidades', 'NVE')));
await caso('F3 outra conta @casan: ler cidade do SEPEN', N, () => getDoc(doc(db(supTodo), 'cidades', 'NVE')));

// ---------- SETORES (recursos liberados por setor) — 16/12/2026: só a DIPEO grava ----------
await caso('setores: técnico ler o próprio setor', S, () => getDoc(doc(db(tecS), 'setores', 'SEPES')));
await caso('setores: admin SEPES liberar recurso no próprio setor', N, () => setDoc(doc(db(adminS), 'setores', 'SEPES'), { recursosHabilitados: ['macromedicao'] }));
await caso('setores: admin SEPEN liberar recurso no próprio setor', N, () => setDoc(doc(db(adminN), 'setores', 'SEPEN'), { recursosHabilitados: ['macromedicao'] }));
await caso('setores: DIPEO Lourenço liberar recurso', S, () => setDoc(doc(db(dipeo), 'setores', 'SEPEN'), { recursosHabilitados: ['macromedicao'] }));
await caso('setores: DIPEO Sheila tirar recurso', S, () => setDoc(doc(db(sheila), 'setores', 'SEPEN'), { recursosHabilitados: [] }));
await caso('setores: admin SEPEN apagar o documento', N, () => deleteDoc(doc(db(adminN), 'setores', 'SEPEN')));

// ---------- CONFIGURAÇÃO DO SEPES COMO MODELO (17/12/2026) ----------
await env.withSecurityRulesDisabled(async (ctx) => {
  const f = ctx.firestore();
  await setDoc(doc(f, 'tiposVazamento', 'tS'), { id: 'tS', nome: 'Ramal', servicoPadrao: 'svS', setor: 'SEPES' });
  await setDoc(doc(f, 'servicos', 'svS'), { id: 'svS', codigo: '5110', descricao: 'Conserto', setor: 'SEPES' });
  await setDoc(doc(f, 'geofones', 'gS'), { id: 'gS', nome: 'SeBa', setor: 'SEPES' });
  await setDoc(doc(f, 'tiposVazamento', 'tM'), { id: 'tM', nome: 'Rede', setor: 'SEPEM' });
});
await caso('modelo: admin SEPEN listar tipos do SEPES', S, () => getDocs(query(collection(db(adminN), 'tiposVazamento'), where('setor', '==', 'SEPES'))));
await caso('modelo: admin SEPEN listar serviços do SEPES', S, () => getDocs(query(collection(db(adminN), 'servicos'), where('setor', '==', 'SEPES'))));
await caso('modelo: admin SEPEN listar geofones do SEPES', S, () => getDocs(query(collection(db(adminN), 'geofones'), where('setor', '==', 'SEPES'))));
await caso('modelo: admin SEPEN ler tipo do SEPEM', N, () => getDoc(doc(db(adminN), 'tiposVazamento', 'tM')));
await caso('modelo: admin SEPEN listar tipos do SEPEM', N, () => getDocs(query(collection(db(adminN), 'tiposVazamento'), where('setor', '==', 'SEPEM'))));
await caso('modelo: admin SEPEN listar tipos sem filtro de setor', N, () => getDocs(collection(db(adminN), 'tiposVazamento')));
await caso('modelo: pendente do SEPEN ler tipo do SEPES', N, () => getDoc(doc(env.authenticatedContext('u_semcad2', { email: 'y@gmail.com', email_verified: true }).firestore(), 'tiposVazamento', 'tS')));
await caso('modelo: admin SEPEN copiar tipo para o SEPEN', S, () => setDoc(doc(db(adminN), 'tiposVazamento', 'SEPEN_tS'), { id: 'SEPEN_tS', nome: 'Ramal', servicoPadrao: 'SEPEN_svS', setor: 'SEPEN' }));
await caso('modelo: admin SEPEN copiar serviço para o SEPEN', S, () => setDoc(doc(db(adminN), 'servicos', 'SEPEN_svS'), { id: 'SEPEN_svS', codigo: '5110', descricao: 'Conserto', setor: 'SEPEN' }));
await caso('modelo: admin SEPEN copiar geofone para o SEPEN', S, () => setDoc(doc(db(adminN), 'geofones', 'SEPEN_gS'), { id: 'SEPEN_gS', nome: 'SeBa', setor: 'SEPEN' }));
await caso('modelo: admin SEPEN editar tipo do SEPES', N, () => setDoc(doc(db(adminN), 'tiposVazamento', 'tS'), { nome: 'Outro' }, { merge: true }));
await caso('modelo: admin SEPEN apagar geofone do SEPES', N, () => deleteDoc(doc(db(adminN), 'geofones', 'gS')));
await caso('modelo: admin SEPEN criar serviço com setor SEPES', N, () => setDoc(doc(db(adminN), 'servicos', 'novoS'), { id: 'novoS', codigo: '1', setor: 'SEPES' }));
await caso('modelo: técnico SEPES ler tipo do SEPES (próprio)', S, () => getDoc(doc(db(tecS), 'tiposVazamento', 'tS')));
await caso('modelo: admin SEPES ler tipo do SEPEN', N, () => getDoc(doc(db(adminS), 'tiposVazamento', 'SEPEN_tS')));

// ---------- TESTADORES DA MACROMEDIÇÃO (21/12/2026) ----------
await env.withSecurityRulesDisabled(async (ctx) => {
  const f = ctx.firestore();
  await setDoc(doc(f, 'meta', 'modulos'), { macromedicao: { situacao: 'dev', testadores: ['tec@casan.com.br', 'adminn@casan.com.br'] }, setorizacao: { situacao: 'dev', testadores: [] } });
  await setDoc(doc(f, 'macros', 'mN'), { setor: 'SEPEN', nome: 'X' });
  await setDoc(doc(f, 'volumesMensais', 'SEPES__F_2026-11'), { setor: 'SEPES', fechado: false });
  await setDoc(doc(f, 'setorizacao', 's1'), { setor: 'SEPES' });
});
await caso('MT técnico testador: ler macro do próprio setor', S, () => getDoc(doc(db(tecS), 'macros', 'm1')));
await caso('MT técnico testador: editar macro do próprio setor', S, () => setDoc(doc(db(tecS), 'macros', 'm1'), { setor: 'SEPES', obs: 'teste MT' }, { merge: true }));
await caso('MT técnico testador: gravar regra de volume', S, () => setDoc(doc(db(tecS), 'regrasVolume', 'SEPES_r1'), { setor: 'SEPES', nome: 'R1' }));
await caso('MT técnico testador: fechar mês', S, () => setDoc(doc(db(tecS), 'volumesMensais', 'SEPES__F_2026-11'), { setor: 'SEPES', fechado: true }, { merge: true }));
await caso('MT técnico testador: gravar macroConfig do setor', S, () => setDoc(doc(db(tecS), 'macroConfig', 'SEPES'), { setor: 'SEPES', unidades: ['MT'] }));
await caso('MT técnico testador: gravar macro com setor SEPEN', N, () => setDoc(doc(db(tecS), 'macros', 'mx'), { setor: 'SEPEN', nome: 'X' }));
await caso('MT técnico testador: ler macro do SEPEN', N, () => getDoc(doc(db(tecS), 'macros', 'mN')));
await caso('MT técnico testador: NÃO ganha a Setorização', N, () => setDoc(doc(db(tecS), 'setorizacao', 's1'), { setor: 'SEPES', x: 1 }, { merge: true }));
await caso('MT técnico testador: apagar macro', N, () => deleteDoc(doc(db(tecS), 'macros', 'm1')));
await caso('MT técnico NÃO testador: ler macro', N, () => getDoc(doc(db(tecS2), 'macros', 'm1')));
await caso('MT admin SEPEN testador: ler macro do SEPES', N, () => getDoc(doc(db(adminN), 'macros', 'm1')));
await caso('MT admin SEPEN testador: ler macro do SEPEN', S, () => getDoc(doc(db(adminN), 'macros', 'mN')));
await caso('MT pendente: ler macro', N, () => getDoc(doc(db(pend), 'macros', 'm1')));
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'meta', 'modulos'), { macromedicao: { situacao: 'liberado', testadores: ['tec@casan.com.br'] } });
});
await caso('MT módulo liberado: técnico (ex-testador) ler macro', N, () => getDoc(doc(db(tecS), 'macros', 'm1')));
await caso('MT módulo liberado: supervisor ler macro (normal)', S, () => getDoc(doc(db(supS), 'macros', 'm1')));
await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore(), 'meta', 'modulos')); });
await caso('MT sem meta/modulos: técnico ler macro', N, () => getDoc(doc(db(tecS), 'macros', 'm1')));
await caso('MT sem meta/modulos: supervisor ler macro', S, () => getDoc(doc(db(supS), 'macros', 'm1')));

console.log(`\n${ok} casos OK, ${falhas.length} falharam`);
falhas.forEach(f => console.log('  ✗ ' + f));
await env.cleanup();
process.exit(falhas.length ? 1 : 0);
