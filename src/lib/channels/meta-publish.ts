import { supabaseAdmin } from '@/lib/flows/admin-client';
import { uploadMediaToMeta } from '@/lib/channels/meta-media';

export interface InstagramPublishOptions {
  accessToken: string;
  instagramUserId: string; // instagram_business_account_id
  caption: string;
  mediaUrl?: string;
  mediaType?: 'IMAGE' | 'CAROUSEL' | 'REELS';
  isCarousel?: boolean;
  childrenUrls?: string[];
}

export interface FacebookPublishOptions {
  accessToken: string;
  pageId: string;
  message: string;
  mediaUrl?: string;
  link?: string;
}

export interface PublishResult {
  success: boolean;
  postId?: string;
  error?: string;
}

/**
 * Publish to Instagram Feed (or Carousel)
 * Uses the Instagram Graph API content publishing flow:
 * 1. Create media container
 * 2. Wait for processing (if needed)
 * 3. Publish the container
 */
export async function publishToInstagram(options: InstagramPublishOptions): Promise<PublishResult> {
  const { accessToken, instagramUserId, caption, mediaUrl, mediaType = 'IMAGE', childrenUrls } = options;
  const baseUrl = 'https://graph.facebook.com/v20.0';

  try {
    let containerId: string;

    if (mediaType === 'CAROUSEL' && childrenUrls && childrenUrls.length > 1) {
      // Create child containers first
      const childIds: string[] = [];
      for (const childUrl of childrenUrls) {
        const childRes = await fetch(`${baseUrl}/${instagramUserId}/media`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({
            image_url: childUrl,
            is_carousel_item: true,
          }),
        });
        const childJson = await childRes.json();
        if (!childRes.ok) throw new Error(childJson.error?.message || 'Failed to create carousel child');
        childIds.push(childJson.id);
      }

      // Create carousel container
      const carouselRes = await fetch(`${baseUrl}/${instagramUserId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          media_type: 'CAROUSEL',
          caption,
          children: childIds,
        }),
      });
      const carouselJson = await carouselRes.json();
      if (!carouselRes.ok) throw new Error(carouselJson.error?.message || 'Failed to create carousel');
      containerId = carouselJson.id;

    } else if (mediaUrl) {
      // Single image/video
      const mediaRes = await fetch(`${baseUrl}/${instagramUserId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          image_url: mediaUrl,
          caption,
          media_type: mediaType,
        }),
      });
      const mediaJson = await mediaRes.json();
      if (!mediaRes.ok) throw new Error(mediaJson.error?.message || 'Failed to create media container');
      containerId = mediaJson.id;

    } else {
      // Text-only post (not supported on IG feed, but supported via container with no media)
      // Actually IG requires media, so we'll throw
      throw new Error('Instagram requires at least one media item (image or video)');
    }

    // Wait for container to be ready (poll status)
    let attempts = 0;
    while (attempts < 30) {
      const statusRes = await fetch(`${baseUrl}/${containerId}?fields=status_code`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const statusJson = await statusRes.json();
      
      if (statusJson.status_code === 'FINISHED') break;
      if (statusJson.status_code === 'ERROR') throw new Error('Media processing failed');
      if (statusJson.status_code === 'EXPIRED') throw new Error('Media container expired');
      
      await new Promise(r => setTimeout(r, 2000));
      attempts++;
    }

    // Publish the container
    const publishRes = await fetch(`${baseUrl}/${instagramUserId}/media_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ creation_id: containerId }),
    });
    const publishJson = await publishRes.json();
    if (!publishRes.ok) throw new Error(publishJson.error?.message || 'Failed to publish');

    return { success: true, postId: publishJson.id };

  } catch (err: any) {
    return { success: false, error: err?.message || 'Instagram publish failed' };
  }
}

/**
 * Publish to Facebook Page Feed
 * Supports text, link, image, or video posts
 */
export async function publishToFacebook(options: FacebookPublishOptions): Promise<PublishResult> {
  const { accessToken, pageId, message, mediaUrl, link } = options;
  const baseUrl = 'https://graph.facebook.com/v20.0';

  try {
    const body: Record<string, any> = { message };

    if (mediaUrl) {
      // Determine if image or video by URL extension
      const isVideo = /\.(mp4|mov|avi|webm)(\?.*)?$/i.test(mediaUrl);
      
      if (isVideo) {
        // Video: upload first, then post
        const videoId = await uploadVideoToFacebook(accessToken, pageId, mediaUrl);
        body.attached_media = [{ media_fbid: videoId }];
      } else {
        // Image: can use direct URL or upload
        body.url = mediaUrl; // For link posts with image
        // Or for photo posts:
        // const photoId = await uploadPhotoToFacebook(accessToken, pageId, mediaUrl);
        // body.attached_media = [{ media_fbid: photoId }];
      }
    }

    if (link) {
      body.link = link;
    }

    const res = await fetch(`${baseUrl}/${pageId}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed to publish to Facebook');

    return { success: true, postId: json.id };

  } catch (err: any) {
    return { success: false, error: err?.message || 'Facebook publish failed' };
  }
}

/**
 * Upload video to Facebook (for video posts)
 */
async function uploadVideoToFacebook(accessToken: string, pageId: string, videoUrl: string): Promise<string> {
  const baseUrl = 'https://graph.facebook.com/v20.0';
  
  // Initiate upload session
  const sessionRes = await fetch(`${baseUrl}/${pageId}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      upload_phase: 'start',
      video_url: videoUrl,
    }),
  });
  const sessionJson = await sessionRes.json();
  if (!sessionRes.ok) throw new Error(sessionJson.error?.message || 'Failed to start video upload');
  
  const videoId = sessionJson.video_id;
  
  // Wait for processing
  let attempts = 0;
  while (attempts < 60) {
    const statusRes = await fetch(`${baseUrl}/${videoId}?fields=status`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const statusJson = await statusRes.json();
    if (statusJson.status?.processing_phase === 'complete') break;
    if (statusJson.status?.processing_phase === 'error') throw new Error('Video processing failed');
    await new Promise(r => setTimeout(r, 5000));
    attempts++;
  }
  
  return videoId;
}

/**
 * Upload photo to Facebook (for photo posts)
 */
export async function uploadPhotoToFacebook(accessToken: string, pageId: string, photoUrl: string): Promise<string> {
  const baseUrl = 'https://graph.facebook.com/v20.0';
  
  const res = await fetch(`${baseUrl}/${pageId}/photos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      url: photoUrl,
      published: false, // Unpublished, will attach to feed post
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || 'Failed to upload photo');
  
  return json.id;
}

/**
 * Get Instagram Business Account ID from Page Access Token
 */
export async function getInstagramBusinessAccount(pageAccessToken: string): Promise<string | null> {
  const res = await fetch(`https://graph.facebook.com/v20.0/me/accounts?fields=instagram_business_account`, {
    headers: { Authorization: `Bearer ${pageAccessToken}` },
  });
  const json = await res.json();
  
  for (const page of json.data ?? []) {
    if (page.instagram_business_account) {
      return page.instagram_business_account.id;
    }
  }
  return null;
}

/**
 * Validate Instagram/Facebook permissions for publishing
 */
export async function validatePublishPermissions(accessToken: string, channel: 'instagram' | 'facebook'): Promise<{ valid: boolean; missing?: string[] }> {
  const requiredPerms = channel === 'instagram' 
    ? ['instagram_content_publish', 'pages_manage_posts', 'pages_read_engagement']
    : ['pages_manage_posts', 'pages_read_engagement'];
  
  const res = await fetch(`https://graph.facebook.com/v20.0/me/permissions`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await res.json();
  
  const granted = (json.data ?? [])
    .filter((p: any) => p.status === 'granted')
    .map((p: any) => p.permission);
  
  const missing = requiredPerms.filter(p => !granted.includes(p));
  
  return { valid: missing.length === 0, missing };
}