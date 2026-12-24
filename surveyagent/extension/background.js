// The agent lives here, in the extension's service worker. The side panel only shows it, so work goes on when it is closed.
importScripts('limits.js', 'core/world_words.js', 'core/world.js', 'core/wants.js', 'core/things.js', 'core/brief.js', 'core/tm.js', 'core/agent_model.js', 'core/nn_model.js', 'core/plan_model.js', 'core/planner.js', 'core/long_model.js', 'core/longplan.js',
  'core/ground.js', 'core/goals.js', 'core/goal_model.js', 'core/goalmodel.js', 'core/talk.js', 'core/talk_model.js', 'core/intent.js', 'core/when.js',
  'core/paper.js', 'core/cv.js', 'core/cvread.js', 'core/fields.js', 'core/field_model.js', 'core/places.js', 'core/trades.js', 'core/jobad.js', 'core/answers.js', 'core/apply.js', 'core/apply_model.js',
  'core/learn.js', 'core/fit.js', 'engine.js', 'long.js', 'service.js', 'profile.js', 'forms.js', 'jobs.js', 'hands.js', 'mission.js');
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true}).catch(() => {});  // clicking the toolbar icon opens the panel
