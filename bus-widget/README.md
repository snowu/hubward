# Next Bus (Claude Android widget)

A home-screen widget made with the Claude app's Android widgets. It reads
`GET /boards` on the worker (`api/src/latest-boards.js`), so it only has times
for stops a Hubward alert is polling right now. Live copy:
https://claude.ai/artifact/XBTcJ771EuLYd3xC8QstH4

- `widget.js`, `widget.json`: the widget. Change them through Claude's
  android-widget-builder skill, which re-checks and republishes them.
- `look.json`: its design brief. `replies.json`: a made-up `/boards` answer
  the checker uses in place of the network.

The worker must be deployed with `/boards` before the widget is installed:
installing makes a real request, and a 404 stops the install.
