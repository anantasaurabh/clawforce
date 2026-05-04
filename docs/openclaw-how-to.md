## sample prompt
create agent image-creator using instructions below
## Create Agent
1. 
use command 
openclaw agents add <agent-name> --workspace ~/.openclaw/workspace-<agent-name>
after the agent is created update, 

##  SOUL.md
##  Identity.md
you will find those file in workspace dir




## Create Agent
1. openclaw agents add <agent-name> --workspace ~/.openclaw/workspace-<agent-name>
## Change SOUL.md
## Change Identity.md



## Add Skill
in the skills folder add your skill in .md file
use skill format
update `openclaw.json` skills section

```json
"skills": {
    "install": {
      "nodeManager": "npm"
    },
    "entries": {
      "drive_tools": {
        "enabled": true
      },
      "post-to-linkedin": {
        "enabled": true
      },
      "post-to-facebook": {
        "enabled": true
      },
      "hello_world": {
        "enabled": true
      }
    }
}   
```

## Infrastructure
- **OpenClaw Server**: Hosted on VPS `opencalw`.
- **Runner**: Hosted on a separate VPS.