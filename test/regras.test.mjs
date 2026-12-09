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
};
const db = (p) => env.authenticatedContext(p.uid, { email: p.email, email_verified: true }).firestore();
const estranho = () => env.authenticatedContext('u_novo', { email: 'novo@gmail.com', email_verified: true }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

async function semear() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    for (const p of Object.values(PERFIS)) await setDoc(doc(f, 'usuarios', p.uid), { nome: p.uid, email: p.email, role: p.role, setor: p.setor, cidade: '', equipe: '' });
    await setDoc(doc(f, 'meta', 'contadores'), { inicializado: true });
    await setDoc(doc(f, 'meta', 'sequencias'), { CIA: 20, ICA: 7 });
    await setDoc(doc(f, 'meta', 'config_SEPES'), { org: 'CASAN' });
    await setDoc(doc(f, 'meta', 'config_SEPEN'), { org: 'CASAN' });
    await setDoc(doc(f, 'meta', 'migracaoSetores'), { concluida: true });
    await setDoc(doc(f, 'cidades', 'CIA'), { nome: 'Criciúma', setor: 'SEPES' });
    await setDoc(doc(f, 'leaks', 'CIA-EQ1-VAZ001'), { id: 'CIA-EQ1-VAZ001', setor: 'SEPES', tipo: null, pendenteComplementacao: true, criadoPor: 'u_tecS', editavelAte: 0 });
    await setDoc(doc(f, 'leaks', 'CIA-EQ1-VAZ002'), { id: 'CIA-EQ1-VAZ002', setor: 'SEPES', tipo: 'Ramal', pendenteComplementacao: false, criadoPor: 'u_tecS', editavelAte: Date.now() + 3600e3 });
    await setDoc(doc(f, 'leaks', 'CIA-EQ1-VAZ003'), { id: 'CIA-EQ1-VAZ003', setor: 'SEPES', tipo: 'Rede', pendenteComplementacao: false, criadoPor: 'u_tecS', editavelAte: 0 });
    await setDoc(doc(f, 'camadas', 'cam1'), { nome: 'rede', setor: 'SEPES', validada: false, criadoPor: 'u_tecS' });
    await setDoc(doc(f, 'campanhas', 'camp1'), { setor: 'SEPES', usuarioUid: 'u_tecS', ativa: true, pontosStr: '[]' });
    await setDoc(doc(f, 'campanhas', 'prog1'), { setor: 'SEPES', programada: true, usuarioUid: null });
    await setDoc(doc(f, 'macros', 'm1'), { setor: 'SEPES', nome: 'ICR252' });
    await setDoc(doc(f, 'setorizacao', 's1'), { setor: 'SEPES' });
  });
}

let ok = 0, falhas = [];
async function caso(nome, deve, fn) {
  try { await (deve ? assertSucceeds(fn()) : assertFails(fn())); ok++; }
  catch (e) { falhas.push(nome + ' — esperado ' + (deve ? 'PERMITIR' : 'BLOQUEAR') + ': ' + (e.message || e).split('\n')[0]); }
}
const S = true, N = false;

await semear();
const { dipeo, adminS, supS, tecS, tecS2, adminN, pend } = PERFIS;

// ---------- USUÁRIOS ----------
// Primeiro login (como o app cria hoje)
const novoDoc = { nome: 'Novo', email: 'novo@gmail.com', foto: '', role: 'pendente', setor: 'SEPES', cidade: '', equipe: '', criadoEm: serverTimestamp() };
await caso('primeiro login: ler o próprio doc inexistente', S, () => getDoc(doc(estranho(), 'usuarios', 'u_novo')));
await caso('primeiro login: ler meta/contadores (app antigo)', S, () => getDoc(doc(estranho(), 'meta', 'contadores')));
await caso('primeiro login: criar como admin', N, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), { ...novoDoc, role: 'admin' }));
await caso('primeiro login: criar em outro setor', N, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), { ...novoDoc, setor: 'SEPEN' }));
await caso('primeiro login: criar com e-mail de outro', N, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), { ...novoDoc, email: 'lourencopz@gmail.com' }));
await caso('primeiro login: criar doc de outra pessoa', N, () => setDoc(doc(estranho(), 'usuarios', 'u_outro'), novoDoc));
await caso('primeiro login: criar como pendente (normal)', S, () => setDoc(doc(estranho(), 'usuarios', 'u_novo'), novoDoc));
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
await caso('técnico: iniciar campanha programada', S, () => setDoc(doc(db(tecS2), 'campanhas', 'prog1'), { status: 'em_andamento', usuarioUid: tecS2.uid }, { merge: true }));
await caso('técnico: mover campanha de setor', N, () => setDoc(doc(db(tecS), 'campanhas', 'camp1'), { setor: 'SEPEN' }, { merge: true }));
await caso('admin: encerrar campanha presa', S, () => setDoc(doc(db(adminS), 'campanhas', 'camp1'), { ativa: false }, { merge: true }));

// ---------- CIDADES / MACRO / SETORIZAÇÃO (não mudaram — conferência) ----------
await caso('técnico: ler cidade', S, () => getDoc(doc(db(tecS), 'cidades', 'CIA')));
await caso('admin: editar cidade', S, () => setDoc(doc(db(adminS), 'cidades', 'CIA'), { nome: 'Criciúma' }, { merge: true }));
await caso('supervisor: ler macro', S, () => getDoc(doc(db(supS), 'macros', 'm1')));
await caso('técnico: ler macro', N, () => getDoc(doc(db(tecS), 'macros', 'm1')));
await caso('admin: ler setorização inexistente', S, () => getDoc(doc(db(adminS), 'setorizacao', 'nao-existe')));

console.log(`\n${ok} casos OK, ${falhas.length} falharam`);
falhas.forEach(f => console.log('  ✗ ' + f));
await env.cleanup();
process.exit(falhas.length ? 1 : 0);
