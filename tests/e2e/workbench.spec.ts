import {test} from './fixtures';
import {sourceEditor} from './editor';
test('production workbench loads editable source', async ({page}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await sourceEditor(page).expectNotText('');
});
