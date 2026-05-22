# Skill: batch-schedule-posts

Batch schedules multiple LinkedIn/Social posts via the Clawforce backend.

## Parameters

- **posts** (array, required): An array of post objects.
  - `content` (string, required): Post text content.
  - `scheduledAt` (string, required): ISO timestamp for scheduling.
  - `status` (string, optional): Status e.g. "approved" or "pending".
  - `targetName` (string, optional): Target page or profile name.
  - `isMediaPending` (boolean, optional): Set to true if waiting for image generation.
- **agentId** (string, optional): The ID of the agent calling this skill (e.g., "linkedin-manager", "facebook-manager", "instagram-manager").
