import test from 'node:test';
import assert from 'node:assert/strict';
import {z} from 'zod';
import {createSchema} from '../src/runtime/schema.js';
import {initialize, applyOperation, projection, migrateDualArchive, assertState, promoteRelation} from '../src/core/engine.js';
import {prepareModelCommand,settleNative} from '../src/runtime/settlement.js';
import {draft as baseDraft, anchor} from './fixtures.mjs';

const schemas = createSchema(z);

function started(extra = {}) {
  const d = baseDraft({
    relations: [
      {id:'rel_lin', name:'林小满', gender:'female', age:12, relationshipLabel:'女儿', occupation:'初一学生', present:true},
      {id:'rel_zhou', name:'周铭', gender:'male', age:26, relationshipLabel:'发小', occupation:'建筑师', present:false},
    ],
    ...extra,
  });
  const s = initialize(d, {}, 'rc59_init', 'test:branch');
  s.world = {date:'2026-12-05', time:'09:00', weather:'晴', timeZone:'Asia/Shanghai'};
  s.calendar = {appointments:{}};
  return schemas.state.parse(s);
}
const op = (s, type, extra = {}) => applyOperation(s, {operationId:'op_' + Math.random().toString(36).slice(2), type, expectedRevision:s.meta.revision, ...extra}, anchor(2));
const code = fn => { try { fn(); return ''; } catch (e) { return e.message; } };

// 1. Schema 与硬隔离：0 岁婴儿、12 岁女儿、45 岁男性都能落；性字段与经济轴被 strip。
test('rc59 §10.1-1 因果档案只有纯关系字段，性字段与经济轴进不来', () => {
  const baby = schemas.relation.parse({id:'rel_baby', name:'婴儿', gender:'male', age:0, relationshipLabel:'儿子'});
  assert.equal(baby.age, 0);
  assert.equal(baby.relationshipLabel, '儿子');
  const dirty = schemas.relation.parse({
    id:'rel_kid', name:'小满', gender:'female', age:12, relationshipLabel:'女儿',
    affection:88, corruption:60, arousal:50, beautyScore:90, starred:true,
    physiology:{chestDetail:'x'}, intimacy:{fetishes:'y'}, limits:{scaleLevel:3}, choker:{worn:true}, cupSize:'C',
  });
  for (const key of ['affection','corruption','arousal','beautyScore','starred','physiology','intimacy','limits','choker','cupSize']) {
    assert.equal(Object.hasOwn(dirty, key), false, key + ' 必须被 strip');
  }
});

// 2. 经济零污染：因果人物不进奖池，assertState 仍然通过。
test('rc59 §10.1-2 因果人物不进奖池，也不影响既有经济断言', () => {
  const s = started();
  assert.equal(Object.values(s.rewardEvents).length, 0);
  assert.equal(projection(s).relations.rel_lin.nonRomantic, true);
  assert.doesNotThrow(() => assertState(s));
});

// 3. 容错分流：模型把 14 岁女孩 / 男性写进 characters 时自动改道 rel_*。
test('rc59 §10.1-3 男性与未成年误写 characters 会被改道进因果档案', () => {
  const before = started();
  const kid = {type:'set', args:['shenghao.characters.char_kid', JSON.stringify({name:'小满', gender:'female', age:14, relationshipLabel:'妹妹', occupation:'初二学生', affection:80, cupSize:'B'})]};
  assert.equal(prepareModelCommand(kid, before, schemas), true);
  assert.equal(kid.args[0], 'shenghao.relations.rel_kid');
  const stored = JSON.parse(kid.args[1]);
  assert.equal(stored.age, 14);
  assert.equal(Object.hasOwn(stored, 'affection'), false);
  assert.equal(Object.hasOwn(stored, 'cupSize'), false);

  const adultMale = {type:'set', args:['shenghao.characters.char_zhou', JSON.stringify({name:'周铭', gender:'male', age:31, relationshipLabel:'合伙人', occupation:'建筑师'})]};
  prepareModelCommand(adultMale, before, schemas);
  assert.equal(adultMale.args[0], 'shenghao.relations.rel_zhou');
});

// 4. 晋升：17→18 自动迁入她们，默认值、分类解除、不可逆与男性例外。
test('rc59 §10.1-4 未成年女性跨过 18 岁晋升进她们，分类解除且默认未分类', () => {
  let s = started();
  s = op(s, 'PLAYER_CREATE_CATEGORY', {scope:'relations', name:'家人'});
  const catId = s.rosterCategories.relations[0].id;
  s = op(s, 'PLAYER_SET_MEMBER_CATEGORY', {scope:'relations', personRef:'rel_lin', categoryId:catId});
  s.relations.rel_lin.age = 17;

  const out = promoteRelation(s, 'rel_lin', 18);
  const c = s.characters[out.toId];
  assert.equal(out.toId, 'char_lin');
  assert.equal(c.affection, 45);
  assert.equal(c.corruption, 0);
  assert.equal(c.arousal, 0);
  assert.equal(c.starred, false);
  assert.equal(c.age, 18);
  assert.equal(c.physiology.virgin, null);
  assert.equal(s.relations.rel_lin, undefined);
  assert.equal(s.identityMap.rel_lin, 'char_lin');
  assert.ok(s.scene.presentCharacterIds.includes('char_lin'));
  assert.ok(!s.scene.presentRelationIds.includes('rel_lin'));
  assert.equal(s.facts['promoted:rel_lin'].prevCategoryName, '家人');
  assert.ok(!s.rosterCategories.relations[0].memberIds.includes('rel_lin'));
  assert.ok(!(s.rosterCategories.women[0]?.memberIds || []).includes('char_lin'));
  assert.doesNotThrow(() => assertState(s));

  // 男性永不晋升
  assert.throws(() => promoteRelation(s, 'rel_zhou', 30), /PROMOTION_INELIGIBLE/);
});

// 5. 场景隔离：现场有因果人物时亲密令牌不出现；incomingPing 不扫因果；分类不投影。
test('rc59 §10.1-5 现场有因果人物时强制非亲密，分类不进上下文', () => {
  let s = started({currentLocation:'江城区·主卧'});
  s.characters.char_a.affection = 90;
  s.characters.char_a.arousal = 60;
  s = op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:'同事'});
  const p = projection(s);
  assert.equal(p.scene.intimateStage, undefined);
  assert.equal(p.relations.rel_lin.nonRomantic, true);
  assert.equal(Object.hasOwn(p, 'rosterCategories'), false);
  assert.equal(p.incomingPing?.characterId === 'rel_lin', false);
});

// 6. 自定义分类全链路：两桶独立、校验、互斥、删除回未分类、与星标正交。
test('rc59 §10.1-6 分类两桶独立、校验齐全、单人互斥、删除不删人', () => {
  let s = started();
  s = op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:'同事'});
  s = op(s, 'PLAYER_CREATE_CATEGORY', {scope:'relations', name:'同事'});
  assert.equal(s.rosterCategories.women[0].name, '同事');
  assert.equal(s.rosterCategories.relations[0].name, '同事');

  assert.equal(code(() => op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:'   '})), 'CATEGORY_NAME_EMPTY');
  assert.equal(code(() => op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:'一二三四五六七八九十一二三'})), 'CATEGORY_NAME_TOO_LONG');
  assert.equal(code(() => op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:'未分类'})), 'CATEGORY_NAME_RESERVED');
  assert.equal(code(() => op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:' 同事 '})), 'CATEGORY_NAME_DUPLICATE');

  const a = s.rosterCategories.women[0].id;
  s = op(s, 'PLAYER_SET_MEMBER_CATEGORY', {scope:'women', personRef:'char_a', categoryId:a});
  s = op(s, 'PLAYER_CREATE_CATEGORY', {scope:'women', name:'朋友'});
  const b = s.rosterCategories.women[1].id;
  s = op(s, 'PLAYER_SET_MEMBER_CATEGORY', {scope:'women', personRef:'char_a', categoryId:b});
  assert.deepEqual(s.rosterCategories.women.find(c => c.id === a).memberIds, []);
  assert.deepEqual(s.rosterCategories.women.find(c => c.id === b).memberIds, ['char_a']);

  s.characters.char_a.starred = true;
  s = op(s, 'PLAYER_DELETE_CATEGORY', {scope:'women', categoryId:b});
  assert.equal(s.characters.char_a.starred, true);
  assert.equal(Object.hasOwn(s.characters, 'char_a'), true);
  assert.equal(s.rosterCategories.women.length, 1);
  assert.equal(s.rosterCategories.women[0].order, 0);
});

// 7. rc.58 旧档迁移：补齐三容器、清洗悬空引用，经济与人物逐字节不动。
test('rc59 §10.1-7 rc.58 旧档补齐容器且不碰经济与既有女性', () => {
  const s = started();
  delete s.relations;
  delete s.rosterCategories;
  delete s.scene.presentRelationIds;
  const snapshot = JSON.stringify({cash:s.user.cashCents, ledger:s.finance.ledger, chars:s.characters});
  const out = migrateDualArchive(s);
  assert.equal(out.changed, true);
  assert.deepEqual(s.relations, {});
  assert.deepEqual(s.rosterCategories, {women:[], relations:[]});
  assert.deepEqual(s.scene.presentRelationIds, []);
  assert.equal(JSON.stringify({cash:s.user.cashCents, ledger:s.finance.ledger, chars:s.characters}), snapshot);
  assert.doesNotThrow(() => schemas.state.parse(s));
});

// ── rc.59 B 轮修复：同一人被误建成两份档案 ─────────────────────────────
test('rc59 B 轮：因果未成年女性被 add 成成年档时改道为关系年龄更新', () => {
  const s = started();
  const cmd = { type: 'set', args: ['shenghao.characters.char_lin_xiaoman', JSON.stringify({ name: '林小满', gender: 'female', age: 19, relationshipLabel: '亲妹妹', occupation: '大一新生', affection: 78, corruption: 8 })] };
  prepareModelCommand(cmd, s, schemas);
  assert.equal(cmd.args[0], 'shenghao.relations.rel_lin');
  const value = JSON.parse(cmd.args[1]);
  assert.equal(value.age, 19);
  assert.equal(Object.hasOwn(value, 'affection'), false);
  assert.equal(Object.hasOwn(value, 'corruption'), false);
});

test('rc59 B 轮：18 岁同样接受，改道后交给晋升通道只产出一份成年档', () => {
  let s = started();
  const cmd = { type: 'set', args: ['shenghao.characters.char_lin', JSON.stringify({ name: '林小满', gender: 'female', age: 18, relationshipLabel: '女儿', occupation: '大一新生' })] };
  prepareModelCommand(cmd, s, schemas);
  assert.equal(cmd.args[0], 'shenghao.relations.rel_lin');
  const merged = JSON.parse(cmd.args[1]);
  assert.equal(merged.age, 18);
  s.relations.rel_lin = merged;
  const out = promoteRelation(s, 'rel_lin', merged.age);
  assert.equal(out.toId, 'char_lin');
  assert.equal(s.characters[out.toId].affection, 45);
  assert.equal(s.characters[out.toId].corruption, 0);
  assert.equal(s.relations.rel_lin, undefined);
});

test('rc59 B 轮：同名不同人不被误并（26 岁总监 / 22 岁陌生同事）', () => {
  const s = started();
  const ceo = { type: 'set', args: ['shenghao.characters.char_lin_xiaoman_ceo', JSON.stringify({ name: '林小满', gender: 'female', age: 26, relationshipLabel: '商业伙伴', addressing: '陆总', occupation: '投行总监' })] };
  prepareModelCommand(ceo, s, schemas);
  assert.equal(ceo.args[0], 'shenghao.characters.char_lin_xiaoman_ceo');

  const peer = { type: 'set', args: ['shenghao.characters.char_lin_colleague', JSON.stringify({ name: '林小满', gender: 'female', age: 22, relationshipLabel: '同事', addressing: '陆总', occupation: '分析师' })] };
  prepareModelCommand(peer, s, schemas);
  assert.equal(peer.args[0], 'shenghao.characters.char_lin_colleague');
});

test('rc59 B 轮：脏档自愈只留成年档，无经济记录时回调初值', () => {
  const s = started();
  const dirty = JSON.parse(JSON.stringify(s.characters.char_a));
  Object.assign(dirty, { id: 'char_lin', name: '林小满', age: 19, affection: 78, corruption: 8, lastSexSceneRevision: 0, profileFixed: null });
  s.characters.char_lin = dirty;
  const out = migrateDualArchive(s);
  assert.equal(out.changed, true);
  assert.equal(s.relations.rel_lin, undefined);
  assert.equal(s.characters.char_lin.affection, 45);
  assert.equal(s.characters.char_lin.corruption, 0);
  assert.equal(s.facts['promoted:rel_lin'].via, 'MIGRATE_HEAL');
});

test('rc59 B 轮：脏档已有经济记录时只合并，不改好感', () => {
  const s = started();
  const dirty = JSON.parse(JSON.stringify(s.characters.char_a));
  Object.assign(dirty, { id: 'char_lin', name: '林小满', age: 19, affection: 78, corruption: 8 });
  s.characters.char_lin = dirty;
  s.rewardEvents.evt_1 = { eventId: 'evt_1', characterId: 'char_lin', eventType: 'SPEND_CREDIT', cashbackCents: 1000, refundedCents: 0, withdrawalId: null, claimedCents: 0, valid: true };
  migrateDualArchive(s);
  assert.equal(s.characters.char_lin.affection, 78);
  assert.equal(s.characters.char_lin.corruption, 8);
  assert.equal(s.relations.rel_lin, undefined);
});

test('rc59 B 轮回归：字段级 age 更新不会被改成带后缀的新关系', () => {
  const s = started();
  const cmd = { type: 'replace', args: ['shenghao.relations.rel_lin.age', '18'] };
  const ok = prepareModelCommand(cmd, s, schemas);
  assert.equal(ok, true);
  assert.equal(cmd.args[0], 'shenghao.relations.rel_lin.age');
  assert.equal(String(cmd.args[1]), '18');
});

test('rc59 B 轮回归：模型只发 age=18 时结算层会晋升成唯一成年档', () => {
  const before = started();
  const candidate = JSON.parse(JSON.stringify(before));
  candidate.relations.rel_lin.age = 18;
  const out = settleNative(before, candidate, anchor(2), '今天是林小满18岁生日。', schemas, {});
  const st = out.state;
  assert.equal(st.relations.rel_lin, undefined);
  assert.ok(st.characters.char_lin);
  assert.equal(st.characters.char_lin.age, 18);
  assert.equal(st.characters.char_lin.affection, 45);
  assert.equal(st.characters.char_lin.corruption, 0);
  assert.ok(st.facts['promoted:rel_lin']);
});


test('rc59 B 轮回归：字段级更新只回写该字段的标量值', () => {
  const s = started();
  const age = { type: 'set', args: ['shenghao.relations.rel_lin.age', JSON.stringify(18)] };
  assert.equal(prepareModelCommand(age, s, schemas), true);
  assert.equal(age.args[0], 'shenghao.relations.rel_lin.age');
  assert.equal(JSON.parse(age.args[1]), 18);

  const mood = { type: 'set', args: ['shenghao.relations.rel_lin.currentMood', JSON.stringify('开心')] };
  assert.equal(prepareModelCommand(mood, s, schemas), true);
  assert.equal(JSON.parse(mood.args[1]), '开心');
});

test('rc59 C-03：生日跨年自动长一岁，且同年只加一次', () => {
  const before = started();
  before.relations.rel_lin.birthday = '06-15';
  before.relations.rel_lin.age = 17;
  before.world = { ...before.world, date: '2026-06-14' };
  const candidate = JSON.parse(JSON.stringify(before));
  candidate.world.date = '2026-06-16';
  const first = settleNative(before, candidate, anchor(2), '过完生日第二天。', schemas, {});
  assert.equal(first.state.relations.rel_lin, undefined);
  assert.ok(first.state.characters.char_lin);
  assert.equal(first.state.characters.char_lin.age, 18);

  const again = JSON.parse(JSON.stringify(first.state));
  again.world.date = '2026-12-01';
  const second = settleNative(first.state, again, anchor(3), '年底了。', schemas, {});
  assert.equal(second.state.characters.char_lin.age, 18);
});

test('rc59 C-03：生日未到不涨岁', () => {
  const before = started();
  before.relations.rel_lin.birthday = '06-15';
  before.world = { ...before.world, date: '2026-06-01' };
  const candidate = JSON.parse(JSON.stringify(before));
  candidate.world.date = '2026-06-10';
  const out = settleNative(before, candidate, anchor(2), '还没到生日。', schemas, {});
  assert.equal(out.state.relations.rel_lin.age, 12);
});
