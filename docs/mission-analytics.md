before we make mission analytics:

The performace providers of each agent should provied an endpoint say get-performance-metrics with parameters: e.g. id(s), start_date, end_date.

I assume Providing multiple id at once can make reporting faster

Depending upon the provider, the endpoint shall return different metrics.

depending upon the provider, ids will vary, e.g. it will be post_id for facebook-managers, instagram-managers linkedin-managers and campaign_ids for meta ad manager, and google ad managers 
---
Now a new agent 'mission-analyzer' will gather all the published post ids per agent (managers like facebook-managers, instagram-managers linkedin-managers and meta ad manager, and google ad managers depending upon who all were engaged in the mission), and would call performance provider for the metrics.

The metrics should then be stored with timestamp, and mission id (for reuse)  agent mission analyzer should create a nice report with graphs and other things based on these data.

Mission analyzer will be invoked manually via button on the Analytics Tab or via create-tasks (as we do for other agents)

So in anlaytics tab of Mission DEtail we will have button Generate 
Report and also Laste Generated on

Additionally.
When invoked mission analyzer also needs to update mission status e.g. Tasks Scheduled (when all tasks are completed by agents, but not all posts are not published yet they are scheduled), Mission Complete (when all the posts are published). 
Note: You should modify this Mission update status logic if there is a better way do handle this