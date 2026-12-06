import { draw, order, requireThat } from './featureCommon.js';
import { HALLS, emptyBonuses, evaluate } from './companionSpecialty.js';
import { companionProfile, companionPresence, saveProfile } from './companionLoreReader.js';
export { companionPresence } from './companionLoreReader.js';

const scenes = {
  field: {
    thing: '药畦',
    sign: '叶脉',
    cue: '新叶尚薄，莫让晨露积在叶心',
    passive: '叶上残留的灵露沿脉缓缓滑落',
    S: ['俯身辨过新叶的脉色，另引细泉润根', '捻开根旁湿土，按向阳背阴分别疏水'],
    A: ['引来一缕相合的灵息，嫩叶轻轻舒展', '循着地气的起伏，替新芽拂去积露'],
    B: ['把竹签依次插回畦边，给新芽留足空隙', '扶正被风吹偏的苇帘，避开初生的嫩叶'],
  },
  alchemy: {
    thing: '丹炉',
    sign: '丹纹',
    cue: '药香初敛，且等余温散尽再揭盖',
    passive: '炉沿留印映出一线暖光',
    S: ['辨过药香的清浊，掐诀分开内外炉温', '从炉底细响听出药性将合，抬手收住火候'],
    A: ['将一缕灵息送入炉底，火色随之澄净', '顺着炉心起伏调匀灵息，药香渐清'],
    B: ['把待用的玉瓶顺手排好，轻掩丹房的窗', '收起案上散落的药签，给炉边腾出空处'],
  },
  forge: {
    thing: '器台',
    sign: '灵纹',
    cue: '灵纹还未稳，先让余热退去',
    passive: '器台上的旧印随灵纹明灭',
    S: ['指腹掠过纹路，点出两处气脉衔接的细微差别', '对着灯影审视灵纹，将走偏的细线引回原处'],
    A: ['让灵息循纹流转，器台上的微光渐趋平稳', '凝神听了片刻回响，以灵力抚平紊乱的纹光'],
    B: ['拾起案角的图纸，用镇纸压平折痕', '拨亮案头灯芯，光恰好落在图纸边缘'],
  },
  pets: {
    thing: '灵泉',
    sign: '爪印',
    cue: '先让小家伙认熟气息，再近身也不迟',
    passive: '泉边旧印散出灵宠熟悉的气息',
    S: ['细辨灵宠喉间低吟，依其习性引它靠近灵泉', '从耳尖轻颤看出灵宠的不安，换了更轻缓的呼唤'],
    A: ['放缓呼吸，以相合的灵息引得灵宠侧耳', '灵息在泉边轻漾，原本躁动的灵宠慢慢伏下'],
    B: ['将食碗移到干燥处，静候灵宠靠近', '拂去软垫上的碎叶，给熟睡的小兽让出地方'],
  },
};
const voices = {
  清冷孤高: {
    pose: ['略一颔首', '未曾抬眸'],
    line: ['先别动。{cue}。', '看清{sign}。其余的，稍后再说。'],
    heart: ['多说无益。那处细微变化，若能自行看出便好。', '倒比我料想的沉得住气。再看片刻。'],
    away: '路远。照旧便好。',
    pause: '不愿让人看见此刻的狼狈。',
  },
  温婉雅致: {
    pose: ['将衣袖仔细拢起', '眉间微舒'],
    line: ['且宽心。{cue}，我记着呢。', '你瞧，这{sign}可比方才清楚些了？'],
    heart: ['若能让这桩事少些周折，便不枉今日相助。', '忙起来总容易忘了时辰。待会儿且提醒一声。'],
    away: '此去山长，愿那边诸事安稳。',
    pause: '只盼气息早些平复，免得旁人挂心。',
  },
  灵动跳脱: {
    pose: ['探头看了一眼，又故作郑重', '悄悄挪近些，忽而扬起眉梢'],
    line: ['嘿，听我的！{cue}。若是成了，可得记我一功。', '瞧这{sign}！我就说嘛，方才那一下可巧得很。'],
    heart: ['先瞧好退路……咳，若是顺利，这份功劳可别忘了我。', '方才那架势，怎么也有几分高人的样子吧？'],
    away: '隔着这么远还惦记这事，我够讲义气吧？',
    pause: '眼下可不能逞强，先把自己照顾好。',
  },
  冷艳桀骜: {
    pose: ['唇边掠过一丝冷笑', '眸光微凝，像是终于来了兴致'],
    line: ['看仔细了。{cue}，莫白费我的工夫。', '这{sign}倒有些意思。别急，我还想看它如何变化。'],
    heart: [
      '循规蹈矩能看出什么？偏想瞧瞧再进一步会怎样。',
      '倒还值得费些心思。能从中看出几分，就凭自己的本事了。',
    ],
    away: '我虽不在，休要敷衍。',
    pause: '这点阻碍，也想叫我低头？',
  },
  慵懒魅惑: {
    pose: ['懒懒偏过头，眼底含着几分笑意', '慢条斯理敛袖，似笑非笑'],
    line: ['急什么呀。{cue}，慢些才有趣。', '这{sign}藏得真巧。你可瞧出来了？'],
    heart: ['难得有件事值得我多看两眼，且不忙说破。', '本想偷个闲，偏又被这点动静勾住了心思。'],
    away: '路上颇闲，倒想听听那边的趣事。',
    pause: '索性歇一歇，旁的事容后再想。',
  },
  沉稳老练: {
    pose: ['仔细察看四周', '略作思量'],
    line: ['依我看，{cue}。', '先记下这处{sign}，稍后自有参照。'],
    heart: ['先看清变化，再留些余地，临事才不至于慌乱。', '眼下还算平稳，最要紧的是别漏了细处。'],
    away: '行程尚远，有变再传讯。',
    pause: '此刻不能分神，暂且收束心念。',
  },
};

// Only public gestures go into work orders. Never copy a panel slip into the narrative.
export function supportGesture(row, hall, turn = 0) {
  const poses = (voices[row.temperament] || voices.沉稳老练).pose;
  return poses[(Math.floor(draw(row.name + '|' + hall) * 256) + Number(turn || 0)) % poses.length];
}

export function localWhisper(row, hall, turn = 0) {
  const scene = scenes[hall],
    voice = voices[row.temperament] || voices.沉稳老练;
  const offset = Math.floor(draw(row.name + '|' + hall) * 256);
  const pick = (items, shift = 0) => items[(offset + Number(turn || 0) + shift) % items.length];
  const format = (s) => s.replace('{cue}', scene.cue).replace('{sign}', scene.sign);
  if (row.presence === 'paused')
    return {
      act: '席印收敛，' + scene.thing + '旁只余静影。',
      line: '暂歇，未有传言。',
      heart: '此刻未传心声。',
    };
  const partner = row.source === '道侣';
  const closeness =
    partner && row.score >= 80
      ? '此事若能并肩做成，倒也称心。'
      : row.score < 71
        ? '交情尚浅，话留几分便好。'
        : '';
  const privateThought = {
    alchemy: '那缕转瞬即逝的香，倒值得记下。',
    forge: '纹路深处还有微光，须耐心些。',
    field: '待新叶舒展，便知这片土合不合宜。',
    pets: '等它肯安稳伏下，便是认了这地方。',
  }[hall];
  const heart = pick(voice.heart, 1) + pick([closeness, privateThought, ''], 2);
  if (row.presence === 'remote')
    return {
      act: pick([scene.passive + '，玉简遥遥有应。', '玉简泛起微光。' + scene.passive + '，殿中仍无来人。']),
      line:
        '玉简传音：' +
        pick([
          voice.away + '记着，' + scene.cue + '。',
          '说起' + scene.thing + '，' + scene.cue + '。' + voice.away,
        ]),
      heart: '相隔山水，只能借玉简捎句话。' + heart,
    };
  const frame = pick(
    ['', '隔着氤氲灵气，', '檐下风起，', '光影微移，', '殿中静了片刻，', '衣角轻动，'],
    Math.floor(offset / 3),
  );
  const pose = pick(voice.pose, Math.floor(offset / 5));
  const work = pick(scene[row.grade] || scene.B, 1);
  return { act: frame + pose + '，' + work + '。', line: format(pick(voice.line)), heart };
}

const hallDuties = {
  field: '灵植培护',
  alchemy: '丹炉火候',
  forge: '熔铸器纹',
  pets: '灵宠饲育',
};
const bearingLead = {
  清冷孤高: ['平日寡言自持，', '神色清寒内敛，'],
  温婉雅致: ['性情温润细密，', '行事周全熨帖，'],
  灵动跳脱: ['平日主意极多、性子活络，', '行事灵动跳脱，'],
  冷艳桀骜: ['行事孤傲果决、眼界颇高，', '性情桀骜不喜俗套，'],
  慵懒魅惑: ['平日似懒散随性，', '举止从容慵懒，'],
  沉稳老练: ['处事老成持重、心思缜密，', '平日沉稳少失手，'],
};
const hallAppraisals = {
  alchemy: {
    S: [
      '深谙药性清浊与分火之术；若邀入丹房，可凭「{spec}」造诣替道主把控火候。',
      '于丹道火候颇有独到造诣；若请入此殿坐镇，成丹与凝纹皆可省却诸多周折。',
    ],
    A: [
      '自身灵息与丹炉地火天然相生；若邀来同修引气，炉火当更为纯粹澄净。',
      '气机醇厚且契合火行；若请入丹房掠阵助火，可令药力交融更趋顺遂。',
    ],
    B: [
      '虽非专修丹道，若邀入殿中静坐护持，亦可替道主分担庶务、安稳心神。',
      '尚未涉足仙庄丹务；若请来炉侧相伴守关，亦能隔绝外扰、略助凝神。',
    ],
  },
  forge: {
    S: [
      '熟稔灵材熔铸与器纹勾连；若邀入器房，可凭「{spec}」功底协理锻造与温养。',
      '于器道铭纹见识老辣；若请来坐镇器台，成器把握与法宝修复皆大有裨益。',
    ],
    A: [
      '自身灵息锋芒与器房炉火相契；若邀入席引气淬炼，可助器纹凝定平稳。',
      '神通气机颇合百炼之道；若请入器房协理，可令熔铸火候更易掌控。',
    ],
    B: [
      '虽未专精铸器，若邀入殿中相伴照应，亦能帮衬杂务、稳固锻造心神。',
      '当前随行在外；若请入器房静守护持，可免道主开炉分心之虞。',
    ],
  },
  field: {
    S: [
      '精熟灵植脉理与培元之法；若邀入药园，可凭「{spec}」手段催发草木生机。',
      '善辨药性寒温与水土肥瘠；若请来打理药畦，灵草抽枝与异变机缘皆可倍增。',
    ],
    A: [
      '自身灵息温润亲木，与药园水土相生；若邀入园涵养地气，草木长势当更繁茂。',
      '气机清冽契合草木吐纳；若请入药园相助，可令畦中灵植更易孕育灵韵。',
    ],
    B: [
      '虽非专司灵植，若邀入园中闲居照看，亦能巡护药畦、分担日常培护。',
      '尚未入园司职；若请来相伴看顾四时晨露，亦可令园中灵机多一分安稳。',
    ],
  },
  pets: {
    S: [
      '深通百兽灵性与血脉调教；若邀入兽房，可凭「{spec}」威仪统御并温养诸宠。',
      '善解异兽低吟与豢养关窍；若请来坐镇灵泉，灵宠投喂与驻守协同皆可大涨。',
    ],
    A: [
      '自身血脉气息令灵兽天然亲近；若邀入席抚慰，驻宠进食与修行当更为驯顺。',
      '神识与灵族气机相投；若请入灵宠房照应，可令园中异兽安稳亲人。',
    ],
    B: [
      '虽非专修御兽，若邀入殿中相伴照料，亦能按时添食、安抚灵宠躁意。',
      '当前尚未入殿；若请来灵泉畔闲居看顾，亦可替道主省去不少饲育琐事。',
    ],
  },
};

export function candidateAppraisal(row, hall, shift = 0) {
  const offset = Math.floor(draw(row.name + '|appraisal|' + hall) * 256) + Number(shift || 0);
  if (row.hall && row.hall !== hall && HALLS[row.hall]) {
    const fromHall = HALLS[row.hall];
    const toHall = HALLS[hall];
    const duty = hallDuties[hall] || '殿内庶务';
    if (row.grade === 'S') {
      return offset % 2 === 0
        ? `现驻${fromHall}主理庶务；其身兼「${row.specialty}」造诣，若改邀至此，将腾出原席转掌${duty}。`
        : `眼下在${fromHall}坐镇；若移席${toHall}，可以「${row.specialty}」之长接掌${duty}。`;
    }
    if (row.grade === 'A') {
      return `现驻${fromHall}相助；其灵息亦与${toHall}相契，若改邀至此将腾出原席转助${duty}。`;
    }
    return `现于${fromHall}静坐相伴；若换至此殿，将腾出原席转护${toHall}清宁。`;
  }
  const leads = bearingLead[row.temperament] || bearingLead.沉稳老练;
  const bodies = (hallAppraisals[hall] || hallAppraisals.alchemy)[row.grade] || hallAppraisals.alchemy.B;
  const lead = leads[offset % leads.length];
  const body = bodies[Math.floor(offset / 2) % bodies.length].replace('{spec}', row.specialty);
  return lead + body;
}

const LEGACY_HALL_HINT_RE = {
  field: /药园|药畦|灵田|灵株|灵草/,
  alchemy: /丹房|炼丹|丹炉|丹火/,
  forge: /器房|炼器|器台|铸器|熔炉/,
  pets: /宠房|兽房|灵宠|灵泉|异兽/,
};

const LEGACY_TAIL_BY_HALL = {
  field: {
    S: '若邀入灵药园，可凭「{spec}」造诣调理药畦水土、催发草木生机。',
    A: '气机与药园草木相契，若邀入灵药园引气润畦，可助灵株舒展孕灵。',
    B: '若邀入灵药园闲居巡护，可替道主看顾四时晨露、护持药畦安稳。',
  },
  alchemy: {
    S: '若邀入炼丹房，可凭「{spec}」火候造诣替道主分火凝丹。',
    A: '灵息与丹炉地火相生，若邀入炼丹房掠阵助火，可令炉温愈发澄净。',
    B: '若邀入炼丹房炉侧守关，可替道主隔绝外扰、稳固凝丹心神。',
  },
  forge: {
    S: '若邀入炼器房，可凭「{spec}」功底协理百炼熔铸与器纹温养。',
    A: '气机锋芒与炉火相投，若邀入炼器房引气淬炼，可助器纹凝定。',
    B: '若邀入炼器房器台静守，可替道主护持炉侧清宁、免开炉分心之虞。',
  },
  pets: {
    S: '若邀入灵宠房，可凭「{spec}」手段调教血脉、统御并温养诸宠。',
    A: '气息令异兽天然亲近，若邀入灵宠房抚慰照应，可令驻宠驯顺安伏。',
    B: '若邀入灵宠房灵泉畔看顾，可替道主安抚诸宠躁意、分担饲育琐务。',
  },
};

export function adaptLegacyNoteForHall(legacyNote, row, hall) {
  const raw = String(legacyNote || '').trim();
  if (!raw) return '';
  // 若旧评语本身已明确点名当前大殿（如专为丹房所写且当前正看丹房），原样保留
  if (LEGACY_HALL_HINT_RE[hall]?.test(raw)) return raw;
  // 提取前半截人物专属底蕴特质（如“身怀傲雪剑骨与太阴寒息”），剥离泛泛的“若邀入殿…”旧尾句后按当前大殿与评级动态落脚
  const splitMatch = raw.match(/^(.{4,28}?)[，,；;]\s*(?:若邀|若请|倘若|倘请|如邀|邀入|请入|若入|入殿|坐镇)/u);
  const lead = splitMatch
    ? splitMatch[1].trim()
    : raw.split(/[，,；;。]/u)[0]?.trim() || '';
  const tailTpl = (LEGACY_TAIL_BY_HALL[hall] || LEGACY_TAIL_BY_HALL.alchemy)[row.grade] || LEGACY_TAIL_BY_HALL.alchemy.B;
  const tail = tailTpl.replace('{spec}', row.specialty || '');
  if (lead.length >= 4 && lead.length <= 30 && !LEGACY_HALL_HINT_RE.field.test(lead) && !LEGACY_HALL_HINT_RE.alchemy.test(lead) && !LEGACY_HALL_HINT_RE.forge.test(lead) && !LEGACY_HALL_HINT_RE.pets.test(lead)) {
    return `${lead}，${tail}`;
  }
  return candidateAppraisal(row, hall);
}

function candidate(s, d, hall, name) {
  const profile = companionProfile(s, d, name);
  if (!profile.who.presence) return undefined;
  const { who, parts, personaAnchor, emotion, temperament, saved } = profile;
  const hallAiNote = saved?.aiProfile?.notes?.[hall] || '';
  const legacyAiNote = saved?.aiProfile?.note || '';
  const row = {
    ...who,
    hall: Object.keys(HALLS).find((k) => s.hallCompanions?.[k]?.name === name) || '',
    personaAnchor,
    emotion,
    temperament,
    aiNote: hallAiNote || legacyAiNote,
    ...evaluate(hall, who, d, parts, saved?.aiProfile),
  };
  const resolvedAiNote = hallAiNote || (legacyAiNote ? adaptLegacyNoteForHall(legacyAiNote, row, hall) : '');
  row.note =
    row.hall === hall
      ? localWhisper(row, hall).act
      : resolvedAiNote
        ? row.hall && HALLS[row.hall] && !resolvedAiNote.includes(HALLS[row.hall])
          ? `现驻${HALLS[row.hall]}；${resolvedAiNote}`
          : resolvedAiNote
        : candidateAppraisal(row, hall);
  return row;
}

export function companionList(state, stat, hall) {
  if (!Object.hasOwn(HALLS, hall)) return [];
  const names = new Set([...Object.keys(stat.道侣 || {}), ...Object.keys(stat.人物 || {})]);
  const rows = [...names]
    .filter((n) => companionPresence(stat, n) === 'active')
    .map((n) => candidate(state, stat, hall, n))
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        'SAB'.indexOf(a.grade) - 'SAB'.indexOf(b.grade) ||
        b.craftTier - a.craftTier ||
        b.score - a.score ||
        b.rank - a.rank ||
        a.name.localeCompare(b.name, 'zh'),
    );
  // Avoid identical vignettes even when several friends share a temperament and grade.
  const used = new Set();
  for (const row of rows) {
    for (let i = 1; i <= 6 && used.has(row.note); i++) {
      if (row.aiNote && row.hall !== hall) break;
      row.note = row.hall === hall ? localWhisper(row, hall, i).act : candidateAppraisal(row, hall, i);
    }
    if (used.has(row.note)) row.note = row.name + row.note;
    used.add(row.note);
  }
  return rows;
}
export function seated(state, stat, hall) {
  const name = state.hallCompanions?.[hall]?.name;
  return name && Object.hasOwn(HALLS, hall) ? candidate(state, stat, hall, name) : undefined;
}
export function companionBonuses(state, stat) {
  const result = emptyBonuses();
  for (const hall of Object.keys(HALLS)) {
    const row = seated(state, stat, hall);
    if (row) for (const key of Object.keys(result)) result[key] += row.bonuses[key];
  }
  return result;
}
export function makeSeat(state, stat, { hall, name }) {
  requireThat(Object.hasOwn(HALLS, hall), '此处没有伴修席');
  const prev = state.hallCompanions?.[hall]?.name || '';
  requireThat(typeof name === 'string' && name !== prev, '此席未变');
  const who = name && candidate(state, stat, hall, name);
  requireThat(!name || who?.presence === 'active', '此人暂时无法入庄伴修');
  return order('seat_change', HALLS[hall] + ' · ' + (name ? '邀约' + name : '送别' + prev), {
    hall,
    name,
    source: who?.source || '',
    prev,
    from: who?.hall || '',
    profile: name ? companionProfile(state, stat, name).saved : null,
    narrative: '',
    details: '伴修席由仙庄静默记录。入席、换殿与撤回无需正文演绎，不增关系或修为。',
  });
}
export function occupy(state, payload) {
  state.hallCompanions ||= {};
  const { hall, name, source } = payload;
  for (const key of Object.keys(HALLS)) {
    if (key === hall || state.hallCompanions[key]?.name === name) {
      delete state.hallCompanions[key];
      if (state.companionWhispers) delete state.companionWhispers[key];
    }
  }
  if (name) {
    state.hallCompanions[hall] = { name, source };
    if (payload.profile) {
      const existing = state.companionProfiles?.[name] || {};
      saveProfile(state, name, {
        ...payload.profile,
        ...(existing.aiProfile ? { aiProfile: existing.aiProfile } : {}),
        ...(existing.profileAuditAttempts && !existing.aiProfile
          ? { profileAuditAttempts: existing.profileAuditAttempts }
          : {}),
      });
    }
  }
}
