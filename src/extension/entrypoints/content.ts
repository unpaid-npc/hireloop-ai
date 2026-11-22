export default defineContentScript({
  matches: [
    '*://*.myworkdayjobs.com/*',
    '*://*.greenhouse.io/*',
    '*://*.lever.co/*',
    '*://*.ashbyhq.com/*',
  ],
  main() {
    console.log('[HireLoop] Content script attached');
  },
});
