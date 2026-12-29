import { test, expect, type Page } from '@playwright/test'
import { nameOf } from '../src/music.ts'
import { type Data, storageKey } from '../src/learning.ts'

async function data(page: Page): Promise<Data> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey)
}
async function answerGuitar(page: Page) {
  const index = await page
    .locator('.ask')
    .evaluate((el) => Array.from(document.querySelectorAll('.fret')).indexOf(el.parentElement!))
  const midi = [64, 59, 55, 50, 45, 40][Math.floor(index / 13)] + (index % 13)
  await page.getByRole('button', { name: nameOf(midi), exact: true }).tap()
}
async function stopPractice(page: Page) {
  await page.getByRole('button', { name: '中止', exact: true }).tap()
  await page.getByRole('button', { name: '中止して練習メニューへ' }).tap()
  await expect(page.locator('.mode')).toHaveCount(5)
}
async function shot(page: Page, name: string) {
  await page.waitForTimeout(380)
  const violations = await page.locator('main, main *').evaluateAll((elements) =>
    elements.flatMap((el) => {
      if (!(el instanceof HTMLElement) || !el.getClientRects().length) return []
      const css = getComputedStyle(el)
      const text = Array.from(el.childNodes).some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      )
      if (text && (parseFloat(css.fontSize) < 12 || !['400', '500'].includes(css.fontWeight)))
        return [el.tagName + ' ' + css.fontSize + ' ' + css.fontWeight]
      if (
        css.backgroundImage.includes('gradient(') ||
        css.boxShadow !== 'none' ||
        css.textShadow !== 'none'
      )
        return [el.tagName + ' decoration']
      const space = [
        css.marginTop,
        css.marginBottom,
        css.paddingTop,
        css.paddingBottom,
        css.paddingLeft,
        css.paddingRight,
        css.rowGap,
        css.columnGap,
      ]
      if (
        space.some((n) => n.endsWith('px') && parseFloat(n) % 4 !== 0) &&
        !el.matches('dialog, .intro, main')
      )
        return [el.tagName + '.' + el.className + ' ' + space.join(' ')]
      return []
    }),
  )
  expect(violations, name).toEqual([])
  await page.screenshot({
    path: 'test-results/' + test.info().project.name + '-' + name + '.png',
    fullPage: true,
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
}
async function checkFretNumbers(page: Page) {
  const numbers = page.locator('.board .fret-number')
  const row = Array.from({ length: 13 }, (_, i) => String(i))
  await expect(numbers).toHaveText([...row, ...row])
  const labels = await numbers.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().toJSON()),
  )
  const cells = await page
    .locator('.board .fret, .board .cell')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
  for (let f = 0; f < 13; f++) {
    expect(labels[f].x).toBe(cells[f].x)
    expect(labels[f + 13].x).toBe(cells[f].x)
    expect(labels[f].bottom).toBeLessThanOrEqual(cells[f].top)
    expect(labels[f + 13].top).toBeGreaterThanOrEqual(cells.at(-1).bottom)
  }
}
async function checkBoard(page: Page, strings: number) {
  await checkFretNumbers(page)
  const cells = page.locator('.board .fret')
  await expect(cells).toHaveCount(13 * strings)
  const coords = await cells.evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().toJSON()))
  expect(coords[0].x).toBeLessThan(coords[12].x)
  expect(coords[0].y).toEqual(coords[12].y)
  expect(coords[13].y).toBeGreaterThan(coords[0].y)
  expect(coords.at(-1).right).toBeLessThanOrEqual(page.viewportSize()!.width)
  await expect(page.locator('.dot')).toHaveCount(6)
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.addInitScript(() => {
    if (!window.OscillatorNode) return
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (time) {
      document.body.dataset.sound = String(Number(document.body.dataset.sound || 0) + 1)
      document.body.dataset.audio = this.context.state
      return start.call(this, time)
    }
  })
  await page.goto('/')
})
test('体験・ヒント・記録・楽器別保存', async ({ page }) => {
  const tap = (s: string) => page.getByText(s, { exact: true }).first().tap()
  await shot(page, 'welcome')
  await tap('3問の練習を始める')
  await checkBoard(page, 6)
  await shot(page, 'quiz')
  await answerGuitar(page)
  await expect(page.getByText('正解', { exact: true })).toBeVisible()
  if (await page.evaluate(() => !!window.OscillatorNode)) {
    await expect(page.locator('body')).toHaveAttribute('data-sound', /\d+/)
    await expect(page.locator('body')).toHaveAttribute('data-audio', 'running')
  } else console.log('Web Audio is unavailable on this test engine')
  await tap('次の問題')
  await tap('ヒント')
  await tap('わからない')
  await tap('次の問題')
  await expect(page.locator('.staff svg')).toBeVisible()
  await shot(page, 'staff')
  await tap('わからない')
  await tap('結果を見る')
  await shot(page, 'result')
  await page.locator('.cta').tap()
  await expect(page.locator('.daily')).toContainText('あと7問')
  await shot(page, 'home')
  await page.getByLabel('記録', { exact: true }).tap()
  await checkFretNumbers(page)
  await shot(page, 'stats')
  await tap('ベース')
  await expect(page.getByText('累計回答 0問')).toBeVisible()
  await page.reload()
  await expect(page.locator('.switcher [aria-pressed=true]')).toHaveText('ベース')
  const stored = await data(page)
  expect([stored.guitar.xp, stored.guitar.total, stored.bass.total]).toEqual([16, 3, 0])
  await tap('読譜トレーニング')
  await expect(page.getByText('ヘ音記号')).toBeVisible()
  await shot(page, 'bass')
  await tap('わからない')
  await page.reload()
  expect((await data(page)).bass.total).toEqual(1)
})
async function freezeQuizClock(page: Page) {
  const now = Date.now()
  await page.clock.install({ time: new Date(now) })
  await page.clock.pauseAt(new Date(now + 60_000))
}

for (const width of [390, 320]) {
  for (const theme of ['dark', 'light']) {
    test(`選択肢の待機・早期表示と自力正解率 ${width}px ${theme}`, async ({ page }) => {
      const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
      const capture = (name: string) => shot(page, `recall-${width}-${theme}-${name}`)
      await page.setViewportSize({ width, height: width === 390 ? 844 : 568 })
      await tap('設定')
      const setting = page.getByLabel('選択肢の表示')
      await expect(setting).toHaveValue('0')
      await expect(setting.locator('option')).toHaveText(['すぐ', '1秒後', '2秒後'])
      await page.getByLabel('テーマ').selectOption(theme === 'light' ? '1' : '0')
      await setting.selectOption('2000')
      await page.reload()
      await tap('設定')
      await expect(setting).toHaveValue('2000')
      await capture('settings')
      await tap('戻る')
      await freezeQuizClock(page)
      await tap('3問の練習を始める')
      await expect(page.locator('.ask')).toBeVisible()
      const hint = page.getByRole('button', { name: 'ヒント' })
      const skip = page.getByRole('button', { name: 'わからない' })
      const choices = page.locator('.choices')
      const option = page.locator('.option').first()
      await expect(option).toBeHidden()
      await expect(option).toBeDisabled()
      await expect(hint).toBeDisabled()
      await expect(skip).toBeDisabled()
      await capture('waiting')
      const before = await choices.boundingBox()
      await page.clock.runFor(800)
      await tap('すぐに表示')
      await expect(option).toBeVisible()
      await expect(option).toBeEnabled()
      await expect(hint).toBeEnabled()
      await expect(skip).toBeEnabled()
      expect(await choices.boundingBox()).toEqual(before)
      await capture('choices')
      await page.clock.runFor(350)
      await answerGuitar(page)
      const { guitar } = await data(page)
      expect(guitar.ms).toBe(350)
      expect(guitar.xp).toBe(10)
      await tap('次の問題')
      await tap('すぐに表示')
      await hint.tap()
      await expect(hint).toBeDisabled()
      await expect(hint).toHaveCSS('opacity', '1')
      await page.clock.runFor(300)
      await answerGuitar(page)
      await stopPractice(page)
      await tap('記録')
      const stats = page.getByRole('region', { name: '自力での正解率' })
      await expect(stats).toContainText('計測開始以降')
      const rows = stats.locator('.recall-row')
      await expect(rows.locator('span')).toHaveText(['全回答', '翌日', '7日以上あけた復習'])
      await expect(rows.locator('small')).toHaveText(['1/2', '', ''])
      await expect(rows.locator('b')).toHaveText(['50%', '—', '—'])
      await capture('stats')
      await tap('ベース')
      await expect(rows.locator('small')).toHaveText(['', '', ''])
      await expect(rows.locator('b')).toHaveText(['—', '—', '—'])
    })
  }
}

test('待機中に中止・再開して残り時間で表示し、次の問題の選択肢は初回描画から隠す', async ({
  page,
}) => {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('設定')
  await page.getByLabel('選択肢の表示').selectOption('1000')
  await tap('戻る')
  await freezeQuizClock(page)
  await tap('3問の練習を始める')
  const option = page.locator('.option').first()
  await page.clock.runFor(400)
  await tap('中止')
  await page.clock.runFor(3000)
  await expect(option).toBeHidden()
  await tap('練習を続ける')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.clock.runFor(599)
  await expect(option).toBeHidden()
  await page.clock.runFor(1)
  await expect(option).toBeVisible()
  await page.clock.runFor(200)
  await tap('中止')
  await page.clock.runFor(2000)
  await tap('練習を続ける')
  await page.clock.runFor(300)
  await tap('わからない')
  expect((await data(page)).guitar.ms).toBe(500)
  // Observe the very first DOM update, before the browser can paint the next question.
  const firstFrame = await page.locator('.advance').evaluate(
    (next: HTMLButtonElement) =>
      new Promise<boolean>((resolve) => {
        const observer = new MutationObserver(() => {
          if (next.isConnected) return
          observer.disconnect()
          const choice = document.querySelector<HTMLButtonElement>('.option')
          resolve(!!choice && choice.disabled && getComputedStyle(choice).visibility === 'hidden')
        })
        observer.observe(document.querySelector('.quiz')!, { childList: true, subtree: true })
        next.click()
      }),
  )
  expect(firstFrame).toBe(true)
  await page.clock.runFor(999)
  await expect(option).toBeHidden()
  await stopPractice(page)
  expect((await data(page)).guitar.total).toBe(1)
})

for (const width of [390, 320]) {
  test(`読譜と五線譜の選択肢の高さ、指板への回答は即時 ${width}px`, async ({ page }) => {
    const tap = (s: string) => page.getByText(s, { exact: true }).first().tap()
    await page.setViewportSize({ width, height: width === 390 ? 844 : 568 })
    await page.getByLabel('設定').tap()
    await page.getByLabel('選択肢の表示').selectOption('1000')
    await page.getByLabel('♯・♭の音').selectOption('on')
    await page.getByLabel('戻る').tap()
    await freezeQuizClock(page)
    await tap('3問の練習を始める')
    await stopPractice(page)
    await tap('読譜トレーニング')
    await expect(page.locator('.staff svg')).toBeVisible()
    await expect(page.locator('.option')).toHaveCount(12)
    const choices = page.locator('.choices')
    const before = await choices.boundingBox()
    await tap('すぐに表示')
    expect(await choices.boundingBox()).toEqual(before)
    await stopPractice(page)
    await tap('指板を確認')
    await tap('この音を練習する')
    await expect(choices).toHaveCount(0)
    await page.getByLabel('5弦・10フレット').tap()
    await expect(page.getByText('正解', { exact: true })).toBeVisible()
    await tap('次の問題')
    await expect(page.locator('.ask')).toBeVisible()
    const staff = page.locator('.staff-option').first()
    await expect(staff).toBeHidden()
    await expect(staff).toBeDisabled()
    const staffBefore = await choices.boundingBox()
    await page.clock.runFor(1000)
    await expect(staff).toBeVisible()
    expect(await choices.boundingBox()).toEqual(staffBefore)
    await page.clock.runFor(300)
    await staff.tap()
    await expect(page.locator('.staff-option.hit')).toHaveCount(1)
  })
}

for (const width of [390, 320]) {
  test(`「すぐに表示」のダブルタップでは回答しない ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 568 })
    await page.getByLabel('設定').tap()
    await page.getByLabel('選択肢の表示').selectOption('2000')
    await page.getByLabel('戻る').tap()
    await freezeQuizClock(page)
    await page.locator('.cta').tap()
    const total = async () => (await data(page)).guitar.total
    const box = (await page.locator('.reveal').boundingBox())!
    // Off centre, where a choice appears underneath the button.
    const x = box.x + box.width / 2 + 20
    const y = box.y + box.height / 2 + 12
    await page.touchscreen.tap(x, y)
    await expect(page.locator('.reveal')).toHaveCount(0)
    const under = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.className,
      [x, y],
    )
    expect(under).toContain('option')
    await page.touchscreen.tap(x, y)
    await page.clock.runFor(299)
    await page.touchscreen.tap(x, y)
    await expect(page.locator('.response')).toHaveCount(0)
    expect(await total()).toBe(0)
    await page.clock.runFor(1)
    await page.touchscreen.tap(x, y)
    await expect(page.locator('.response')).toBeVisible()
    expect(await total()).toBe(1)
  })
}

test('翌日と7日以上あけた復習の自力正解率を別々に表示する', async ({ page }) => {
  const tap = (s: string) => page.getByText(s, { exact: true }).first().tap()
  await tap('3問の練習を始める')
  await stopPractice(page)
  // Revisit the same G3 question on three dates, including a correct answer with a hint.
  for (const day of [1, 2, 10]) {
    await page.clock.setFixedTime(new Date(2026, 4, day, 12))
    await tap('指板を確認')
    await tap('この音を練習する')
    if (day === 2) await tap('ヒント')
    await page.getByLabel('5弦・10フレット').tap()
    await stopPractice(page)
  }
  await page.getByLabel('記録', { exact: true }).tap()
  await expect(page.locator('.recall-row small')).toHaveText(['2/3', '0/1', '1/1'])
  await expect(page.locator('.recall-row b')).toHaveText(['67%', '0%', '100%'])
})

test('中止の取り消しと途中終了で回答済みの記録だけを残す', async ({ page }) => {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('3問の練習を始める')
  const missedPosition = await page.locator('.question p').innerText()
  await tap('わからない')
  await tap('次の問題')
  await tap('ヒント')
  const prompt = await page.locator('.question').innerText()
  await tap('中止')
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, 'stop')
  await tap('練習を続ける')
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await page.locator('.question').innerText()).toBe(prompt)
  await expect(page.locator('.hint')).toBeVisible()
  await stopPractice(page)
  await page.reload()
  const { guitar } = await data(page)
  expect([guitar.total, guitar.xp]).toEqual([1, 3])
  await page.getByLabel('記録', { exact: true }).tap()
  await tap('回答時間')
  await expect(page.locator('.chart b').last()).toHaveText(/\d+\.\d/)
  await tap('苦手な問題を復習する')
  await expect(page.locator('.question p')).toHaveText(missedPosition)
  await answerGuitar(page)
  await tap('結果を見る')
  await expect(page.getByText('1問中1問を自力で正解')).toBeVisible()
  await tap('練習メニューへ戻る')
  await expect(page.locator('.mode')).toHaveCount(5)
})
test('G3とオクターブ違い・双方向・拡大', async ({ page }) => {
  const tap = (s: string) => page.getByText(s, { exact: true }).first().tap()
  await tap('3問の練習を始める')
  await stopPractice(page)
  await shot(page, 'practice')
  const heights = await page.locator('.mode').evaluateAll((els) => els.map((el) => el.clientHeight))
  expect(Math.min(...heights)).toBeGreaterThan(58)
  await tap('指板を確認')
  await expect(page.locator('.lit')).toHaveCount(3)
  await shot(page, 'board')
  await tap('この音を練習する')
  await shot(page, 'link')
  await tap('拡大')
  await checkFretNumbers(page)
  expect((await page.locator('.fret').first().boundingBox())!.width).toBeGreaterThanOrEqual(44)
  await tap('全体表示')
  await page.getByLabel('5弦・10フレット').tap()
  await expect(page.locator('.lit')).toHaveCount(3)
  await expect(page.getByText('正解', { exact: true })).toBeVisible()
  await shot(page, 'answer')
  await tap('次の問題')
  await expect(page.locator('.staff-option svg')).toHaveCount(3)
  await shot(page, 'reverse')
  await expect(page.locator('.staff-option').last()).toBeInViewport({ ratio: 1 })
  await page.locator('.staff-option').first().tap()
  await expect(page.locator('.staff-option.hit')).toHaveCount(1)
  await stopPractice(page)
  await tap('指板を確認')
  await tap('この音を練習する')
  await page.getByLabel('1弦・3フレット').tap()
  await expect(page.getByText('選んだ実音は G4')).toBeVisible()
  await expect(page.locator('.lit')).toHaveCount(3)
})
test('小さい画面・多弦・ライト・ミュート', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const tap = (s: string) => page.getByText(s, { exact: true }).first().tap()
  await page.getByLabel('設定').tap()
  await page.getByLabel('弦数').selectOption('8')
  await page.getByLabel('テーマ').selectOption('1')
  await page.getByLabel('効果音').uncheck()
  await shot(page, 'settings')
  await page.getByLabel('戻る').tap()
  await tap('3問の練習を始める')
  await checkBoard(page, 8)
  await shot(page, 'eight')
  await tap('わからない')
  expect(await page.locator('body').getAttribute('data-sound')).toBeNull()
  await stopPractice(page)
  await shot(page, 'cards-small')
  await tap('指板を確認')
  await page.getByLabel('8弦・開放弦').tap()
  await shot(page, 'ledger')
  await expect(page.getByText('実音 F♯1 ・ 記譜 F♯2')).toBeVisible()
  await tap('この音を練習する')
  await checkBoard(page, 8)
  await tap('わからない')
  await tap('次の問題')
  await shot(page, 'small')
})
test('全弦構成で0〜12Fを表示し、楽器ごとに設定を保存する', async ({ page }) => {
  await page.locator('.cta').tap()
  await stopPractice(page)
  await page.getByText('指板を確認', { exact: true }).tap()
  for (const [inst, sizes] of [
    ['ギター', [6, 7, 8]],
    ['ベース', [4, 5, 6]],
  ] as const) {
    await page.getByText(inst, { exact: true }).tap()
    for (const n of sizes) {
      await page.getByLabel('設定').tap()
      await page.getByLabel('弦数').selectOption(String(n))
      await page.getByLabel('戻る').tap()
      await checkBoard(page, n)
    }
  }
  await page.reload()
  const stored = await data(page)
  expect([stored.guitar.strings, stored.bass.strings]).toEqual([8, 6])
})

test('10問の連続正解・実績・デイリー達成', async ({ page }) => {
  await page.locator('.cta').tap()
  await stopPractice(page)
  await page.getByText('指板トレーニング', { exact: true }).tap()
  for (let i = 1; i <= 10; i++) {
    await answerGuitar(page)
    await expect(page.locator('.combo')).toHaveText(i + '問連続正解')
    if ([3, 5, 10].includes(i)) await expect(page.locator('.feedback.bonus')).toBeVisible()
    if (i === 10) await shot(page, 'combo')
    await page.locator('.response .cta').tap()
  }
  await expect(page.locator('.score b')).toHaveText('100%')
  const p = (await data(page)).guitar
  expect(p.best).toBe(10)
  expect(p.xp).toBe(100)
  expect(p.badges).toContain('デイリー達成')
  await shot(page, 'best')
  await page.getByText('練習メニューへ戻る', { exact: true }).tap()
  await expect(page.locator('.complete')).toBeVisible()
  await shot(page, 'complete')
  await page.getByText('指板トレーニング', { exact: true }).tap()
  for (let i = 1; i <= 10; i++) {
    await answerGuitar(page)
    if (i === 10) await expect(page.locator('.level-up')).toHaveText('レベル2に到達')
    await page.locator('.response .cta').tap()
  }
  await expect(page.getByText('レベル2に到達')).toBeVisible()
})
test('左利き・ドロップD・出題弦・拡大時の向き', async ({ page }) => {
  await page.getByLabel('設定').tap()
  await page.getByLabel('左利き用の指板').check()
  await page.locator('summary').tap()
  await page.getByLabel('6弦の開放音').selectOption('38')
  for (let i = 0; i < 5; i++) await page.locator('.string-keys button').nth(i).tap()
  await expect(page.locator('.string-keys button').last()).toBeDisabled()
  await shot(page, 'tuning')
  await page.getByLabel('戻る').tap()
  await page.locator('.cta').tap()
  await expect(page.locator('.question p')).toContainText('6弦')
  await stopPractice(page)
  await page.getByText('指板を確認', { exact: true }).tap()
  const first = page.getByLabel('1弦・開放弦')
  const twelfth = page.getByLabel('1弦・12フレット')
  expect((await first.boundingBox())!.x).toBeGreaterThan((await twelfth.boundingBox())!.x)
  await page.getByLabel('6弦・開放弦').tap()
  await expect(page.getByText('実音 D2 ・ 記譜 D3')).toBeVisible()
  await shot(page, 'left')
  await page.getByText('拡大', { exact: true }).tap()
  await expect(first).toBeInViewport()
  await page.getByLabel('6弦・12フレット').tap()
  await checkFretNumbers(page)
  await expect(page.getByText('実音 D3 ・ 記譜 D4')).toBeVisible()
  await page.reload()
  expect((await data(page)).guitar.activeStrings).toEqual([6])
})
test('♯・♭の有無を選べ、指板はテーマによらずローズウッド色', async ({ page }) => {
  await page.locator('.cta').tap()
  await stopPractice(page)
  const choose = async (value: string) => {
    await page.getByRole('button', { name: '設定' }).tap()
    await page.getByLabel('♯・♭の音').selectOption(value)
    await page.getByLabel('戻る').tap()
  }
  await choose('on')
  await expect(page.locator('.range')).toContainText('♯・♭ あり')
  await page.getByText('指板トレーニング', { exact: true }).tap()
  await expect(page.locator('.option')).toHaveCount(12)
  await stopPractice(page)
  await choose('off')
  await expect(page.locator('.range')).toContainText('♯・♭ なし')
  await page.getByText('指板トレーニング', { exact: true }).tap()
  await expect(page.locator('.option')).toHaveCount(7)
  await stopPractice(page)
  await page.getByText('指板を確認', { exact: true }).tap()
  await expect(page.locator('.fret em').filter({ hasText: /[♯♭]/ })).toHaveCount(0)
  const wood = () =>
    page.locator('.wood').evaluate((el) => {
      const css = getComputedStyle(el)
      return [css.backgroundColor, css.backgroundImage.slice(0, 9)]
    })
  expect(await wood()).toEqual(['rgb(74, 42, 32)', 'url("data'])
  await page.getByLabel('設定').tap()
  await page.getByLabel('テーマ').selectOption('1')
  await page.getByLabel('戻る').tap()
  expect(await wood()).toEqual(['rgb(74, 42, 32)', 'url("data'])
  await shot(page, 'wood-light')
  await page.reload()
  expect((await data(page)).guitar.accidentals).toBe('off')
})
test('成績の削除は確認後に選んだ楽器だけを消す', async ({ page }) => {
  await page.locator('.cta').tap()
  await page.getByText('わからない', { exact: true }).tap()
  await stopPractice(page)
  await page.getByText('ベース', { exact: true }).tap()
  await page.getByLabel('設定').tap()
  const button = page.getByRole('button', { name: 'ギターの成績を削除' })
  await expect(page.getByRole('button', { name: 'ベースの成績を削除' })).toBeDisabled()
  await button.tap()
  await expect(page.getByRole('dialog')).toContainText('回答 1問')
  await shot(page, 'clear')
  await page.getByRole('button', { name: 'キャンセル' }).tap()
  await expect(page.getByRole('dialog')).toBeHidden()
  const before = await data(page)
  expect(before.guitar.total).toBe(1)
  await button.tap()
  await page.getByRole('button', { name: '削除する', exact: true }).tap()
  await expect(page.getByRole('status')).toHaveText('ギターの成績を削除しました。')
  await expect(button).toBeDisabled()
  await page.reload()
  const after = await data(page)
  expect([after.guitar.total, after.guitar.xp, after.guitar.cards]).toEqual([0, 0, {}])
  expect([after.settings, after.bass]).toEqual([before.settings, before.bass])
})
test('高速進行中は中止確認で一時停止し誤答時は手動にする', async ({ page }) => {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('設定')
  await page.getByLabel('正解後の進み方').selectOption('500')
  await tap('戻る')
  await tap('3問の練習を始める')
  await answerGuitar(page)
  await tap('中止')
  await page.waitForTimeout(650)
  await expect(page.locator('header b')).toHaveText('1 / 3')
  await tap('練習を続ける')
  await expect(page.locator('header b')).toHaveText('2 / 3')
  await tap('わからない')
  await page.waitForTimeout(650)
  await expect(page.locator('header b')).toHaveText('2 / 3')
  await tap('次の問題')
  await expect(page.locator('header b')).toHaveText('3 / 3')
})
test('バックアップの保存・復元・キャンセル・破損ファイルの拒否', async ({ page }) => {
  await page.locator('.cta').tap()
  await page.getByText('わからない', { exact: true }).tap()
  await stopPractice(page)
  await page.getByLabel('設定').tap()
  const original = await data(page)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('書き出す').tap(),
  ])
  const path = test.info().outputPath('fret.json')
  await download.saveAs(path)
  await page.getByRole('combobox', { name: '楽器', exact: true }).selectOption('bass')
  const file = page.locator('input[type=file]')
  await file.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(page.getByRole('status')).toContainText('読み込めませんでした')
  await file.setInputFiles(path)
  await page.getByText('キャンセル').tap()
  expect((await data(page)).settings.instrument).toBe('bass')
  await file.setInputFiles(path)
  await page.getByText('置き換えて復元').tap()
  await expect(page.getByRole('status')).toContainText('復元しました')
  await page.reload()
  expect(await data(page)).toEqual(original)
})
test('インストール用ファイルとオフライン再読込', async ({ page, browserName, context }) => {
  test.skip(browserName !== 'chromium', 'Playwrightのオフライン制御はChromiumで確認')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await page.locator('.cta').tap()
  await checkBoard(page, 6)
})
