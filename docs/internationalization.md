# Interface languages

The player can choose English or Brazilian Portuguese on the landing page or campaign menu. A saved `deepSeaLocale` choice takes precedence over browser language. Unsupported languages fall back to English. If browser storage is unavailable, the selector keeps the choice for the current URL with the `lang` query parameter.

Language changes reload the current page. Campaign and tutorial progress use map IDs and remain independent of translated names. The map builder reads the same preference. The opening cinematic has Portuguese subtitles; its recorded narration remains English.

For static landing and game HTML, add Portuguese text and accessibility attributes to `src/i18n/static-copy.ts`. Dynamic UI uses `tr(english, portuguese)` in the rendering layer. Keep simulation identifiers and enum values in their original form. When updating a campaign map, add its stable ID and localized copy in `src/i18n/campaign-maps.ts`; tutorial maps are in `src/i18n/tutorial-maps.ts`. Custom map names and descriptions remain user-authored.

Use `Intl` with the selected locale for numbers, and translate singular and plural forms where counts are shown. Do not translate names or labels by changing game data used for comparisons or saved progress. Check narrow layouts, translated accessibility text, the tutorial, and both language settings when changing player-facing copy.

Run `npm test` for unit coverage and `npm run test:e2e -- tests/e2e/locale.spec.ts` for browser coverage (with Playwright's Chromium installed). The locale browser tests cover selection, browser defaults, progress preservation, tutorial, editor, mobile layout, and blocked storage.
