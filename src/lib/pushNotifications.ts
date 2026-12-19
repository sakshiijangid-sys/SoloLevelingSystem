import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { pushSubscriptionWrite } from './firestoreSchemas';

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function registerReminderServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function endpointToDocId(endpoint: string): Promise<string> {
  const data = new TextEncoder().encode(endpoint);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `sub_${hex.slice(0, 32)}`;
}

export async function subscribeDeviceToWebPush(userId: string, vapidPublicKey: string): Promise<void> {
  if (!isWebPushSupported()) {
    throw new Error('This browser does not support Web Push notifications.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was blocked. Allow notifications in your browser settings.');
  }

  const registration = await registerReminderServiceWorker();
  if (!registration) {
    throw new Error('Could not register the notification service worker.');
  }

  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint || '';
  const p256dh = json.keys?.p256dh || '';
  const auth = json.keys?.auth || '';
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Browser returned an incomplete push subscription.');
  }

  const subId = await endpointToDocId(endpoint);
  await setDoc(
    doc(db, 'users', userId, 'pushSubscriptions', subId),
    pushSubscriptionWrite.parse({
      userId,
      endpoint,
      keys: { p256dh, auth },
      userAgent: (navigator.userAgent || 'Browser').slice(0, 256),
      createdAt: serverTimestamp(),
    })
  );
}

export async function unsubscribeDeviceFromWebPush(userId: string): Promise<void> {
  if (!isWebPushSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration('/sw.js');
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe().catch(() => {});
    const subId = await endpointToDocId(endpoint);
    await deleteDoc(doc(db, 'users', userId, 'pushSubscriptions', subId)).catch(() => {});
    return;
  }

  const snap = await getDocs(query(collection(db, 'users', userId, 'pushSubscriptions'), limit(10)));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
}

export async function showLocalReminderNotification(title: string, body: string, url = '/today') {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }
  const safePath = url.startsWith('/') && !url.startsWith('//') ? url : '/today';
  try {
    const registration = await navigator.serviceWorker?.getRegistration('/sw.js');
    if (registration) {
      await registration.showNotification(title, {
        body,
        icon: '/favicon.png',
        badge: '/favicon.png',
        tag: `alarm-${safePath}`,
        data: { url: safePath },
      });
      return;
    }
    new Notification(title, { body, icon: '/favicon.png' });
  } catch {
    // Ignore browser restrictions silently
  }
}
