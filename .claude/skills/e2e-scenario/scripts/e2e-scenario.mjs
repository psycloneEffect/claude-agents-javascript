/** e2e-scenario 補助スクリプト: ユーザーストーリーから Gherkin または Playwright の骨組みを生成する。 */
import { readFileSync } from 'node:fs';
import { CliError, oneOf, readText, runCli } from '../../_shared/cli.mjs';

const VERSION = '1.1.0';

/**
 * ストーリーの言語ごとの定義。出力はストーリーと同じ言語で書く。
 * negativeHint: 受け入れ条件自体が異常系なら、派生の異常系シナリオは作らない。
 */
const LANGUAGES = [
  {
    format: /^As (?<article>an?|the) (?<role>.+?), I want (?<goal>.+?)(?:,? so that (?<benefit>.+?))?\.?$/i,
    negativeHint: /\b(?:invalid|error|fail(?:s|ed|ure)?|without|cannot|can't|unauthori[sz]ed|forbidden|no (?:matching|data|results?))\b/i,
    toStory: ({ article, role, goal, benefit }) => ({
      role: `${article.toLowerCase()} ${role}`,
      goal,
      title: goal.replace(/^to /i, '').replace(/^./, (c) => c.toUpperCase()),
      benefit: (benefit ?? '').trim(),
    }),
    happy: ({ role }, criterion) => ({
      title: criterion,
      given: [`I am signed in as ${role}`, 'TODO: preconditions and test data'],
      when: [`TODO: the action that satisfies "${criterion}"`],
      then: [criterion, 'TODO: the exact result shown on screen'],
    }),
    negative: (criterion) => ({
      title: `${criterion} (invalid input or no permission)`,
      given: ['TODO: a user without permission, or invalid input'],
      when: [`TODO: attempt the action for "${criterion}"`],
      then: ['an error message is shown', 'no data is changed'],
    }),
    header: ({ role, goal, title, benefit }) => [
      `Feature: ${title}`,
      `  As ${role}, I want ${goal}`,
      ...(benefit ? [`  so that ${benefit}`] : []),
    ],
    keywords: { scenario: 'Scenario', given: 'Given', when: 'When', then: 'Then', and: 'And' },
  },
  {
    format: /^(?<role>.+?)として[、,]\s*(?<goal>.+?)たい[。.]?\s*(?:なぜなら|それは)?(?<benefit>.*)$/,
    negativeHint: /ない場合|エラー|失敗|不正|invalid|error|fail|without/i,
    toStory: ({ role, goal, benefit }) => {
      // 動詞の連用形で切り出しているので「たい」を補う
      const wish = /[ぁ-ん]$/.test(goal) ? `${goal}たい` : goal;
      return { role, goal: wish, title: wish, benefit: benefit.replace(/^[\s。.]+|[\s。.]+$/g, '') };
    },
    happy: ({ role }, criterion) => ({
      title: criterion,
      given: [`${role}でログインしている`, 'TODO: 前提データ'],
      when: [`TODO: 「${criterion}」を満たす操作`],
      then: [criterion, 'TODO: 画面上の具体的な期待表示'],
    }),
    negative: (criterion) => ({
      title: `${criterion}（入力不正・権限なし）`,
      given: ['TODO: 権限のないユーザー、または不正な入力値'],
      when: [`TODO: 「${criterion}」の操作を試みる`],
      then: ['エラーメッセージが表示される', 'データは変更されない'],
    }),
    header: ({ role, goal, title, benefit }) => [
      '# language: ja',
      `機能: ${title}`,
      `  ${role}として、${goal}`,
      ...(benefit ? [`  なぜなら${benefit}`] : []),
    ],
    keywords: { scenario: 'シナリオ', given: '前提', when: 'もし', then: 'ならば', and: 'かつ' },
  },
];

function parseStory(text) {
  const [first, ...rest] = text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (!first) throw new CliError('ストーリーが空です');
  const language = LANGUAGES.find(({ format }) => format.test(first));
  if (!language) throw new CliError("ストーリー形式を解釈できません: 「〜として、〜したい。なぜなら〜」または 'As a ..., I want ..., so that ...'");
  return {
    ...language.toStory(language.format.exec(first).groups),
    language,
    criteria: rest.map((line) => line.replace(/^(?:[-*・]|\d+[.)])\s*/, '')),
  };
}

function buildScenarios(story) {
  const { language, goal, criteria } = story;
  return (criteria.length > 0 ? criteria : [goal]).flatMap((criterion) => [
    { tag: 'happy', ...language.happy(story, criterion) },
    ...(language.negativeHint.test(criterion) ? [] : [{ tag: 'negative', ...language.negative(criterion) }]),
  ]);
}

const RENDERERS = {
  gherkin: (story, scenarios) => {
    const { header, keywords } = story.language;
    return [
      ...header(story),
      ...scenarios.flatMap((scenario) => [
        '', `  @${scenario.tag}`, `  ${keywords.scenario}: ${scenario.title}`,
        ...['given', 'when', 'then'].flatMap((phase) =>
          scenario[phase].map((text, i) => `    ${i === 0 ? keywords[phase] : keywords.and} ${text}`)),
      ]),
    ].join('\n');
  },
  // fixme にしておき、中身のないテストが成功扱いになるのを防ぐ
  playwright: ({ title, language: { keywords } }, scenarios) => [
    "import { expect, test } from '@playwright/test';",
    '',
    `test.describe(${JSON.stringify(title)}, () => {`,
    scenarios.map((scenario) => [
      `  test.fixme(${JSON.stringify(scenario.title)}, { tag: '@${scenario.tag}' }, async ({ page }) => {`,
      ...scenario.given.map((text) => `    // ${keywords.given}: ${text}`),
      "    await page.goto('/');",
      ...scenario.when.map((text) => `    // ${keywords.when}: ${text}`),
      ...scenario.then.map((text) => `    // ${keywords.then}: ${text}`),
      "    await expect(page.getByRole('heading')).toHaveText('TODO');",
      '  });',
    ].join('\n')).join('\n\n'),
    '});',
  ].join('\n'),
};

runCli(
  {
    description: 'ユーザーストーリーと受け入れ条件から E2E シナリオの骨組みを生成する。',
    usage: 'e2e-scenario.mjs <ストーリーファイル | -> [--format gherkin|playwright]',
    version: VERSION,
    options: { format: { type: 'string', default: 'gherkin' } },
    minPositionals: 1,
    maxPositionals: 1,
  },
  ({ values, positionals: [file] }) => {
    const render = RENDERERS[oneOf('format', values.format, Object.keys(RENDERERS))];
    const story = parseStory(file === '-' ? readFileSync(0, 'utf8') : readText(file));
    console.log(render(story, buildScenarios(story)));
  },
);
