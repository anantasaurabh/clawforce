# Skill: upload-image-to-cdn

Uploads an image to the Clawforce CDN and updates a pending post.

## Parameters

- **localPath** (string, required): The absolute path to the image file on the local system.
- **postId** (string, required): The Firestore document ID of the post in `pending_posts` to update.
- **filename** (string, optional): The name to save the file as on the CDN. If not provided, a unique name will be generated.
