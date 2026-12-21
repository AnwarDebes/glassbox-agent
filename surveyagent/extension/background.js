// The agent lives here, in the extension's service worker. The side panel only shows it, so work goes on when it is closed.
importScripts('core/tm.js', 'core/agent_model.js', 'core/nn_model.js', 'core/plan_model.js', 'core/planner.js', 'core/long_model.js', 'core/longplan.js',
  'core/ground.js', 'core/goals.js', 'core/goal_model.js', 'core/goalmodel.js', 'core/talk.js', 'core/talk_model.js', 'core/intent.js', 'core/when.js',
  'core/paper.js', 'core/cv.js', 'core/cvread.js', 'engine.js', 'long.js', 'service.js', 'profile.js', 'jobs.js');
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true}).catch(() => {});  // clicking the toolbar icon opens the panel
