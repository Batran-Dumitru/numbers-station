# Records docs/demo.gif from one live 1Claw run with dummy values: vhs docs/demo.tape (from the repo root).
Output docs/demo.gif
Set Shell bash
Set FontSize 16
Set Width 1200
Set Height 700
Set Padding 24
Set Margin 18
Set MarginFill "#d79921"
Set BorderRadius 10
Set WindowBar RingsRight
Set WindowBarSize 36
Set Framerate 15
Set TypingSpeed 25ms
Set Theme "Gruvbox Light"
Set WaitPattern /build \$$/

Hide
Type "export PS1='\[\e[1;33m\]build\[\e[0m\] \$ ' && . docs/setup.sh && clear" Enter
Wait@20s
Show
Type "# 01 goal: a secret message I can post in public. First a pad, each page opens once" Enter
Type "numbers print summer --from fleet-research --to fleet-deploy --pages 3" Enter
Wait@40s
Type "# 02 agent A writes" Enter
Type `M=$(agent-a send summer "Meet me at the old bridge at noon"); echo "$M"` Enter
Wait@30s
Sleep 4s
Type "# 03 agent B has the other half of the page" Enter
Type `agent-b read summer "$M"` Enter
Wait@30s
Sleep 3s
Type "# 04 the page is gone now, so the numbers are only numbers" Enter
Type `agent-b read summer "$M"` Enter
Wait@30s
Sleep 5s
