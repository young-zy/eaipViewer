import test from 'node:test'
import assert from 'node:assert/strict'
import { alternateTemplateUrl, decorative, documentPath, templateImages, templateScript } from './template.js'

const base = 'https://eaip.sinofsx.org/Data/EAIP2026-09.V1.3/'
const page = base + 'HtmlTemplate/Html/THREEFREETEXT_AIP.html'

test('the Chinese preface loads its GeneralDoc script by jsId on reload', () => {
  const id = 'ae86c6bf2cabb53c5042c1f575fdee64'
  const url = page + '?language=ch&type=0.1%20%E5%89%8D%E8%A8%80&jsId=' + id
  assert.equal(templateScript(url), base + 'GeneralDoc/' + id + '.js')
})

test('optional edition folder and fallback type follow the template paths', () => {
  assert.equal(templateScript(page + '?fileName=EN&jsId=abc'), base + 'EN/GeneralDoc/abc.js')
  assert.equal(templateScript(page + '?type=0.1%20Intro'), base + 'GeneralDoc/THREEFREETEXT_0.1%20Intro_AIP.js')
})

test('unrelated pages and unsafe path segments do not add dependencies', () => {
  assert.equal(templateScript(base + 'other.html?jsId=abc'), null)
  assert.equal(templateScript(page + '?fileName=..&jsId=abc'), null)
  assert.equal(templateScript(page + '?jsId=..%2Fabc'), null)
})

test('all general templates use GeneralDoc and AOI uses the airport folder', () => {
  const folder = base + 'HtmlTemplate/HTML/'
  const names = 'THREEFREETEXT GENSUPAICRECORD GENABBR GENLOCATIONINDICATORS GENRADIONAVIGATIONAID GENSUNRISESUNSET FLIGHTAREA CTAAREA APPAREA ROUTE RADIONAVAID DESIGNATEDPOINT WARNING ADINDEX ADCERTIFICATION'
  for (const name of names.split(' ')) {
    const url = folder + name + '_AIP.html'
    assert.equal(templateScript(url + '?jsId=id'), base + 'GeneralDoc/id.js')
    const suffix = ['THREEFREETEXT', 'ROUTE', 'WARNING'].includes(name) ? '_1' : ''
    assert.equal(templateScript(url + '?type=1'), base + 'GeneralDoc/' + name + suffix + '_AIP.js')
  }
  const airport = folder + 'AOI_AIP.html?locationIndicatorIcao=ZWTN'
  assert.equal(templateScript(airport), base + 'Terminal/ZWTN/AOI_AIP.js')
  assert.equal(templateScript(airport + '&jsId=abc&fileName=EN'), base + 'EN/Terminal/ZWTN/abc.js')
  assert.equal(templateScript(folder + 'AOI_AIP.html?jsId=abc'), null)
})

test('dynamic images are relative to the page and deduplicated', () => {
  const text = String.raw`"Images\\图 1.PNG", "Images/图 1.PNG", "Images/a.jpg", "Images/../outside.png"`
  assert.deepEqual(templateImages(text, page), ['图 1.PNG', 'a.jpg'].map(name => new URL('Images/' + name, page).href))
})

test('path normalization keeps URL parameters and filters directory nodes', () => {
  assert.equal(documentPath('/Data/Terminal\\ZWTN\\'), null)
  assert.equal(documentPath('/Data\\A.PDF'), '/Data/A.PDF')
  assert.equal(alternateTemplateUrl(page + '?jsId=ABC'), page.replace('/Html/', '/HTML/') + '?jsId=ABC')
  assert.equal(alternateTemplateUrl(base + 'GeneralDoc/id.js'), null)
  assert.equal(decorative(base + 'HtmlTemplate/Style/css/Image/down_hover.png'), true)
  assert.equal(decorative(base + 'HtmlTemplate/Html/Images/down.png'), false)
})
