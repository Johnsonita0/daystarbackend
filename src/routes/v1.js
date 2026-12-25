import { createBusinessSubmission, getBusinesses } from '../controllers/businesses.js'
import { getMemberDashboard } from '../controllers/dashboard.js'
import {
  assignDepartmentMember,
  createAdminAd,
  createAdminContent,
  deleteAdminContent,
  createAdminDepartment,
  createAdminMember,
  createMemberApplication,
  generateAdminMemberTemporaryPassword,
  createSermonUploadUrl,
  getAdminLiveStream,
  getPublicLiveStream,
  importAdminMembers,
  listAdminAds,
  listAdminContent,
  listAdminDepartments,
  listMemberApplications,
  listPublishedContent,
  removeDepartmentMember,
  reviewMemberApplication,
  searchAdminMembers,
  setAdminMemberPassword,
  setAdminMemberPin,
  stopLiveStream,
  updateAdminAdStatus,
  updateAdminContentStatus,
  updateAdminContent,
  updateAdminDepartment,
  updateAdminLiveStream,
  updateAdminMember,
} from '../services/admin-management.js'
import { getAdminDashboard, reviewBusinessAd } from '../services/admin.js'
import {
  createWorkerAffiliationRequest,
  createDepartmentOperation,
  deleteDepartmentOperation,
  listManagedDepartments,
  listDepartmentOperations,
  listMyDepartmentWorkspaces,
  removeManagedDepartmentMember,
  reviewWorkerAffiliationRequest,
  updateManagedDepartmentMember,
  updateDepartmentOperation,
} from '../services/department-operations.js'
import {
  createCommunityMessage,
  listCommunityRoomMembers,
  listCommunityMessages,
  listCommunityRooms,
  removeCommunityMessage,
  updateCommunityRoomMember,
} from '../services/community.js'
import {
  listAdminBirthdays,
  listTodayBirthdayCelebrants,
  listUpcomingBirthdayCelebrants,
  updateOwnBirthday,
} from '../services/birthdays.js'
import { isCronAuthorized, sendTodayBirthdayEmails } from '../services/birthday-email.js'
import {
  createBirthdayComment,
  getBirthdayCommunity,
  listRecentBirthdayComments,
  removeBirthdayCommentReaction,
  removeBirthdayPostReaction,
  setBirthdayCommentReaction,
  setBirthdayPostReaction,
} from '../services/birthday-community.js'
import {
  getBirthdaySmsSettings,
  getOwnSmsPreference,
  saveBirthdaySmsSettings,
  sendAdminBirthdaySms,
  sendTodayBirthdaySms,
  updateOwnSmsPreference,
} from '../services/birthday-sms.js'
import { getBulkSmsPreview, sendBulkSmsToMembers } from '../services/bulk-sms-campaign.js'
import { getSeasonalEmailPreview, sendSeasonalEmail } from '../services/seasonal-email.js'
import { sendSeasonalSms } from '../services/seasonal-sms.js'
import {
  getWorkerEvangelismReport,
  listAdminEvangelismReports,
  reviewAdminEvangelismReport,
  saveWorkerEvangelismReport,
  sendWorkerReportSms,
} from '../services/evangelism-reports.js'
import {
  changeOwnPassword,
  changeOwnPasswordWithCurrent,
  refreshSession,
  requestSignInCode,
  signIn,
  signOut,
  verifyOwnPassword,
  verifySignInCode,
} from '../services/auth.js'
import { completePasswordSetup } from '../services/password-setup.js'
import { getLockPinStatus, resetLockPin, saveLockPin, verifyLockPin } from '../services/lock-screen.js'
import { listAdvertisements } from '../services/businesses.js'
import {
  getBibleChapter,
  listBibleBooks,
  listBibleChapters,
  listBibleTranslations,
} from '../services/bible.js'
import { getBiblePreference, saveBiblePreference } from '../services/bible-preferences.js'
import { deleteBibleNote, listBibleNotes, saveBibleNote } from '../services/bible-notes.js'
import { getOwnIdCard } from '../services/id-card.js'
import {
  createLandingMediaUploadUrl,
  createVisitorPlan,
  getLandingContent,
  listVisitorPlans,
  replyToVisitorPlan,
  saveLandingContent,
  updateVisitorPlanStatus,
} from '../services/landing-management.js'
import {
  createMemberGalleryPhoto,
  createMemberGalleryUploadUrl,
  createProfilePhotoUploadUrl,
  createBirthdayPhotoUploadUrl,
  createServicePhoto,
  createServicePhotoUploadUrl,
  listMemberGalleryPhotos,
  listServicePhotos,
  removeSavedServicePhoto,
  saveProfilePhoto,
  saveBirthdayPhoto,
  saveServicePhoto,
} from '../services/gallery.js'
import { requireAuthenticatedUser, requireMember, requireRole } from '../middleware/authentication.js'
import { HttpError, readJsonBody, sendJson, sendPublicJson } from '../utils/http.js'
import { validateNewPassword } from '../validators/auth.js'
import {
  listAdminOfferingAccounts,
  listOfferingAccounts,
  listPaystackBanks,
  resolvePaystackAccount,
  saveOfferingAccount,
  updateOfferingAccount,
  getOfferingSetupStatus,
} from '../services/offering.js'
import { getPublicRealtimeConfig, getSupabaseConfig } from '../services/supabase.js'
import {
  getAdminMemberDetails,
  getOwnMemberFormSubmission,
  importGoogleSheetMembers,
  sendImportedMemberWelcomeEmails,
  updateOwnMemberFormSubmission,
} from '../services/member-sheet-import.js'
import {
  getPushConfiguration,
  removePushSubscription,
  savePushSubscription,
  dispatchPushNotification,
} from '../services/push-notifications.js'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notifications.js'
import {
  createPrayerRequest,
  deletePrayerRequest,
  listPrayerRequests,
  updatePrayerRequest,
} from '../services/prayer-requests.js'
import {
  heartbeatMemberActivitySession,
  startMemberActivitySession,
} from '../services/member-activity.js'
import {
  createFinanceEntry,
  createInventoryItem,
  createInventoryRequisition,
  createInventoryUpdate,
  listFinanceEntries,
  listInventory,
  reviewInventoryRequisition,
  reviewInventoryUpdate,
  sendFinanceReport,
} from '../services/inventory.js'

export async function handleV1Route(request, response, requestUrl) {
  if (requestUrl.pathname === '/api/v1/inventory' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (!['worker', 'admin', 'pastoral_team'].includes(user.role)) {
      throw new HttpError(403, 'Inventory is available to workers and pastoral leadership.')
    }
    sendJson(response, 200, { data: await listInventory(user) })
    return
  }

  if (requestUrl.pathname === '/api/v1/inventory/items' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, { data: await createInventoryItem(await readJsonBody(request), admin.id) })
    return
  }

  if (requestUrl.pathname === '/api/v1/inventory/updates' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (user.role !== 'worker') throw new HttpError(403, 'Only workers can submit inventory updates.')
    sendJson(response, 201, { data: await createInventoryUpdate(await readJsonBody(request), user.id) })
    return
  }

  if (requestUrl.pathname === '/api/v1/inventory/requisitions' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (!['worker', 'admin', 'pastoral_team'].includes(user.role)) {
      throw new HttpError(403, 'Inventory requisitions are available to workers and pastoral leadership.')
    }
    sendJson(response, 201, { data: await createInventoryRequisition(await readJsonBody(request), user.id) })
    return
  }

  const inventoryUpdate = requestUrl.pathname.match(
    /^\/api\/v1\/inventory\/updates\/([0-9a-f-]{36})$/i,
  )
  if (inventoryUpdate && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await reviewInventoryUpdate(inventoryUpdate[1], await readJsonBody(request), admin.id),
    })
    return
  }

  const inventoryRequisition = requestUrl.pathname.match(
    /^\/api\/v1\/inventory\/requisitions\/([0-9a-f-]{36})$/i,
  )
  if (inventoryRequisition && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await reviewInventoryRequisition(inventoryRequisition[1], await readJsonBody(request), admin.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/finance' && ['GET', 'POST'].includes(request.method)) {
    const admin = await requireRole(request, 'admin')
    if (request.method === 'GET') {
      sendJson(response, 200, { data: await listFinanceEntries() })
      return
    }
    sendJson(response, 201, { data: await createFinanceEntry(await readJsonBody(request), admin.id) })
    return
  }

  if (requestUrl.pathname === '/api/v1/finance/send-report' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await sendFinanceReport(await readJsonBody(request)) })
    return
  }

  if (requestUrl.pathname === '/api/v1/prayer-requests') {
    const user = await requireAuthenticatedUser(request)
    if (request.method === 'GET') {
      sendJson(response, 200, { data: await listPrayerRequests(user) })
      return
    }
    if (request.method === 'POST') {
      sendJson(response, 201, { data: await createPrayerRequest(user.id, await readJsonBody(request)) })
      return
    }
    throw new HttpError(405, 'This prayer requests method is not supported.')
  }

  const prayerRequest = requestUrl.pathname.match(/^\/api\/v1\/prayer-requests\/([0-9a-f-]{36})$/i)
  if (prayerRequest && request.method === 'PATCH') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, { data: await updatePrayerRequest(prayerRequest[1], user, await readJsonBody(request)) })
    return
  }
  if (prayerRequest && request.method === 'DELETE') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, { data: await deletePrayerRequest(prayerRequest[1], user) })
    return
  }

  if (requestUrl.pathname === '/api/v1/notifications') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) {
      throw new HttpError(403, 'Set your password before accessing notifications.')
    }
    if (request.method === 'GET') {
      sendJson(response, 200, { data: await listNotifications(user.id) })
      return
    }
    if (request.method === 'PATCH') {
      sendJson(response, 200, { data: await markAllNotificationsRead(user.id) })
      return
    }
    throw new HttpError(405, 'This notifications request method is not supported.')
  }

  const notification = requestUrl.pathname.match(
    /^\/api\/v1\/notifications\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i,
  )
  if (notification && request.method === 'PATCH') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) {
      throw new HttpError(403, 'Set your password before accessing notifications.')
    }
    sendJson(response, 200, {
      data: await markNotificationRead(user.id, notification[1]),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/form-details') {
    const user = await requireAuthenticatedUser(request)
    if (request.method === 'GET') {
      sendJson(response, 200, { data: await getOwnMemberFormSubmission(user.id) })
      return
    }
    if (request.method === 'PATCH') {
      sendJson(response, 200, {
        data: await updateOwnMemberFormSubmission(user.id, await readJsonBody(request, 128 * 1024)),
      })
      return
    }
    throw new HttpError(405, 'This profile details method is not supported.')
  }

  if (requestUrl.pathname === '/api/v1/push/config' && request.method === 'GET') {
    sendJson(response, 200, { data: getPushConfiguration() })
    return
  }

  if (requestUrl.pathname === '/api/v1/push/subscription') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) {
      throw new HttpError(403, 'Set your password before enabling device notifications.')
    }
    if (request.method === 'POST') {
      sendJson(response, 201, {
        data: await savePushSubscription(user.id, await readJsonBody(request)),
      })
      return
    }
    if (request.method === 'DELETE') {
      const body = await readJsonBody(request)
      sendJson(response, 200, {
        data: await removePushSubscription(user.id, body.endpoint),
      })
      return
    }
    throw new HttpError(405, 'This device notification request method is not supported.')
  }

  if (requestUrl.pathname === '/api/v1/push/test' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) {
      throw new HttpError(403, 'Set your password before testing device notifications.')
    }
    const result = await dispatchPushNotification([user.id], {
      title: 'Daystar notifications are working',
      body: 'This test notification reached this device.',
      url: ['admin', 'pastoral_team'].includes(user.role) ? '/admin/' : user.role === 'worker' ? '/app/workers/' : '/app/',
      tag: 'daystar-test',
    })
    sendJson(response, 200, { data: result })
    return
  }

  if (requestUrl.pathname === '/api/v1/realtime/config' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: getPublicRealtimeConfig() }, 3600)
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/login' && request.method === 'POST') {
    const session = await signIn(await readJsonBody(request))
    sendJson(response, 200, { data: session })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/send-code' && request.method === 'POST') {
    sendJson(response, 202, {
      data: await requestSignInCode(await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/verify-code' && request.method === 'POST') {
    sendJson(response, 200, {
      data: await verifySignInCode(await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/me' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, { data: user })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/change-password' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (!user.mustChangePassword) {
      throw new HttpError(409, 'This account does not require first-login password setup.')
    }
    const body = await readJsonBody(request)
    const newPassword = validateNewPassword(body?.newPassword)
    const token = request.headers.authorization.match(/^Bearer\s+(.+)$/i)[1]
    sendJson(response, 200, {
      data: await changeOwnPassword(token, { id: user.id, password: newPassword }),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/password-setup' && request.method === 'POST') {
    sendJson(response, 200, {
      data: await completePasswordSetup(await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/lock-pin') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) throw new HttpError(403, 'Set your new password before creating a lock PIN.')
    if (request.method === 'GET') {
      sendJson(response, 200, {
        data: { ...(await getLockPinStatus(user.id)), lockPinRequired: user.lockPinRequired },
      })
      return
    }
    if (request.method === 'POST') {
      sendJson(response, 200, { data: await saveLockPin(user.id, await readJsonBody(request)) })
      return
    }
  }

  if (requestUrl.pathname === '/api/v1/auth/lock-pin/reset' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) throw new HttpError(403, 'Set your new password before resetting your lock PIN.')
    const body = await readJsonBody(request)
    await verifyOwnPassword(user, body.currentPassword)
    sendJson(response, 200, { data: await resetLockPin(user.id, body) })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/lock-pin/verify' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) throw new HttpError(403, 'Set your new password before unlocking your workspace.')
    const body = await readJsonBody(request)
    sendJson(response, 200, { data: await verifyLockPin(user.id, body.pin) })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/update-password' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) throw new HttpError(409, 'Use first-login password setup for this account.')
    const token = request.headers.authorization.match(/^Bearer\s+(.+)$/i)[1]
    sendJson(response, 200, {
      data: await changeOwnPasswordWithCurrent(token, user, await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/refresh' && request.method === 'POST') {
    const body = await readJsonBody(request)
    const session = await refreshSession(body.refreshToken)
    sendJson(response, 200, { data: session })
    return
  }

  if (requestUrl.pathname === '/api/v1/auth/logout' && request.method === 'POST') {
    const authorization = request.headers.authorization ?? ''
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) throw new HttpError(401, 'Sign in is required.')
    await signOut(token)
    sendJson(response, 200, { data: { signedOut: true } })
    return
  }

  if (requestUrl.pathname === '/api/v1/activity/session' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 201, {
      data: await startMemberActivitySession(user.id, await readJsonBody(request), request),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/activity/session/heartbeat' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, {
      data: await heartbeatMemberActivitySession(user.id, await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/community/rooms' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) {
      throw new HttpError(403, 'Set a new password before accessing community rooms.')
    }
    sendJson(response, 200, { data: await listCommunityRooms(user) })
    return
  }

  const communityRoomMembers = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/community\/rooms\/([0-9a-f-]{36})\/members$/i,
  )
  if (communityRoomMembers && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await listCommunityRoomMembers(communityRoomMembers[1], {
        limit: requestUrl.searchParams.get('limit') || '50',
        offset: requestUrl.searchParams.get('offset') || '0',
      }),
    })
    return
  }

  const communityMessages = requestUrl.pathname.match(
    /^\/api\/v1\/community\/rooms\/([0-9a-f-]{36})\/messages(?:\/([0-9a-f-]{36}))?$/i,
  )
  if (communityMessages) {
    const user = await requireAuthenticatedUser(request)
    if (user.mustChangePassword) {
      throw new HttpError(403, 'Set a new password before accessing community rooms.')
    }
    const [, roomId, messageId] = communityMessages
    if (request.method === 'GET' && !messageId) {
      sendJson(response, 200, { data: await listCommunityMessages(roomId, user) })
      return
    }
    if (request.method === 'POST' && !messageId) {
      const body = await readJsonBody(request)
      sendJson(response, 201, { data: await createCommunityMessage(roomId, body.message, user) })
      return
    }
    if (request.method === 'DELETE' && messageId) {
      sendJson(response, 200, { data: await removeCommunityMessage(roomId, messageId, user) })
      return
    }
  }

  const communityRoomMember = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/community\/rooms\/([0-9a-f-]{36})\/members\/([0-9a-f-]{36})$/i,
  )
  if (communityRoomMember && ['POST', 'DELETE'].includes(request.method)) {
    const admin = await requireRole(request, 'admin')
    sendJson(response, request.method === 'POST' ? 201 : 200, {
      data: await updateCommunityRoomMember(
        communityRoomMember[1],
        communityRoomMember[2],
        request.method === 'POST',
        admin.id,
      ),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/advertisements' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: await listAdvertisements() }, 30)
    return
  }

  if (requestUrl.pathname === '/api/v1/content' && request.method === 'GET') {
    sendPublicJson(response, 200, {
      data: await listPublishedContent(requestUrl.searchParams.get('type') || ''),
    }, 60)
    return
  }

  if (requestUrl.pathname === '/api/v1/bible/notes') {
    const profileId = await requireMember(request)
    if (!profileId) throw new HttpError(401, 'Sign in is required to manage Bible notes.')

    if (request.method === 'GET') {
      const reference = {
        translationId: requestUrl.searchParams.get('translationId'),
        bookId: requestUrl.searchParams.get('bookId'),
        chapterId: requestUrl.searchParams.get('chapterId'),
      }
      const hasReference = ['translationId', 'bookId', 'chapterId']
        .some((key) => requestUrl.searchParams.has(key))
      sendJson(response, 200, {
        data: await listBibleNotes(profileId, hasReference ? reference : undefined),
      })
      return
    }
    if (request.method === 'PUT') {
      sendJson(response, 200, { data: await saveBibleNote(profileId, await readJsonBody(request)) })
      return
    }
    if (request.method === 'DELETE') {
      sendJson(response, 200, {
        data: await deleteBibleNote(profileId, {
          translationId: requestUrl.searchParams.get('translationId'),
          bookId: requestUrl.searchParams.get('bookId'),
          chapterId: requestUrl.searchParams.get('chapterId'),
          verseNumber: requestUrl.searchParams.get('verseNumber'),
        }),
      })
      return
    }
    throw new HttpError(405, 'This Bible notes request method is not supported.')
  }

  if (requestUrl.pathname === '/api/v1/bible/preferences') {
    const profileId = await requireMember(request)
    if (!profileId) throw new HttpError(401, 'Sign in is required to manage Bible settings.')

    if (request.method === 'GET') {
      sendJson(response, 200, { data: await getBiblePreference(profileId) })
      return
    }
    if (request.method === 'PUT') {
      sendJson(response, 200, {
        data: await saveBiblePreference(profileId, await readJsonBody(request)),
      })
      return
    }
    throw new HttpError(405, 'This Bible settings request method is not supported.')
  }

  if (requestUrl.pathname === '/api/v1/bible/translations' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: listBibleTranslations() }, 86_400)
    return
  }

  const bibleBooks = requestUrl.pathname.match(
    /^\/api\/v1\/bible\/translations\/([a-z0-9-]+)\/books$/,
  )
  if (bibleBooks && request.method === 'GET') {
    sendPublicJson(response, 200, { data: await listBibleBooks(bibleBooks[1]) }, 86_400)
    return
  }

  const bibleChapters = requestUrl.pathname.match(
    /^\/api\/v1\/bible\/translations\/([a-z0-9-]+)\/books\/([A-Z0-9]+)\/chapters$/,
  )
  if (bibleChapters && request.method === 'GET') {
    sendPublicJson(response, 200, {
      data: await listBibleChapters(bibleChapters[1], bibleChapters[2]),
    }, 86_400)
    return
  }

  const bibleChapter = requestUrl.pathname.match(
    /^\/api\/v1\/bible\/translations\/([a-z0-9-]+)\/books\/([A-Z0-9]+)\/chapters\/([A-Z0-9]+)$/,
  )
  if (bibleChapter && request.method === 'GET') {
    sendPublicJson(response, 200, {
      data: await getBibleChapter(bibleChapter[1], bibleChapter[2], bibleChapter[3]),
    }, 86_400)
    return
  }

  if (requestUrl.pathname === '/api/v1/landing-content' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: await getLandingContent() }, 30)
    return
  }

  if (requestUrl.pathname === '/api/v1/visitor-plans' && request.method === 'POST') {
    sendJson(response, 201, { data: await createVisitorPlan(await readJsonBody(request)) })
    return
  }

  if (requestUrl.pathname === '/api/v1/member-applications' && request.method === 'POST') {
    sendJson(response, 201, { data: await createMemberApplication(await readJsonBody(request)) })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/photo-upload-url' && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createProfilePhotoUploadUrl(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/id-card' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, { data: await getOwnIdCard(user) })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile' && request.method === 'PATCH') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await saveProfilePhoto(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/birthday' && request.method === 'PATCH') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await updateOwnBirthday(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/sms-preference' && request.method === 'GET') {
    const profileId = await requireMember(request)
    sendJson(response, 200, { data: await getOwnSmsPreference(profileId) })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/sms-preference' && request.method === 'PATCH') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await updateOwnSmsPreference(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/birthday-photo-upload-url' && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createBirthdayPhotoUploadUrl(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/birthday-photo' && request.method === 'PATCH') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await saveBirthdayPhoto(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/birthdays/today' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker', 'admin', 'pastoral_team'].includes(user.role)) {
      throw new HttpError(403, 'Birthday celebrations are available to signed-in parish users.')
    }
    sendJson(response, 200, { data: await listTodayBirthdayCelebrants() })
    return
  }

  if (requestUrl.pathname === '/api/v1/birthdays/upcoming' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker', 'admin', 'pastoral_team'].includes(user.role)) {
      throw new HttpError(403, 'Birthday celebrations are available to signed-in parish users.')
    }
    sendJson(response, 200, { data: await listUpcomingBirthdayCelebrants() })
    return
  }

  if (requestUrl.pathname === '/api/v1/birthdays/comments/recent' && request.method === 'GET') {
    const profileId = await requireMember(request)
    sendJson(response, 200, { data: await listRecentBirthdayComments(profileId) })
    return
  }

  const birthdayCommunity = requestUrl.pathname.match(
    /^\/api\/v1\/birthdays\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/community$/i,
  )
  if (birthdayCommunity && request.method === 'GET') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await getBirthdayCommunity(birthdayCommunity[1], profileId),
    })
    return
  }

  const birthdayComments = requestUrl.pathname.match(
    /^\/api\/v1\/birthdays\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/comments$/i,
  )
  if (birthdayComments && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createBirthdayComment(
        birthdayComments[1],
        profileId,
        await readJsonBody(request),
      ),
    })
    return
  }

  const birthdayPostReaction = requestUrl.pathname.match(
    /^\/api\/v1\/birthdays\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/reactions$/i,
  )
  if (birthdayPostReaction && ['PUT', 'DELETE'].includes(request.method)) {
    const profileId = await requireMember(request)
    const data = request.method === 'PUT'
      ? await setBirthdayPostReaction(
        birthdayPostReaction[1],
        profileId,
        await readJsonBody(request),
      )
      : await removeBirthdayPostReaction(birthdayPostReaction[1], profileId)
    sendJson(response, 200, { data })
    return
  }

  const birthdayCommentReaction = requestUrl.pathname.match(
    /^\/api\/v1\/birthdays\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/comments\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/reactions$/i,
  )
  if (birthdayCommentReaction && ['PUT', 'DELETE'].includes(request.method)) {
    const profileId = await requireMember(request)
    const [celebrantId, commentId] = birthdayCommentReaction.slice(1)
    const data = request.method === 'PUT'
      ? await setBirthdayCommentReaction(
        celebrantId,
        commentId,
        profileId,
        await readJsonBody(request),
      )
      : await removeBirthdayCommentReaction(celebrantId, commentId, profileId)
    sendJson(response, 200, { data })
    return
  }

  if (requestUrl.pathname === '/api/v1/worker/evangelism-report' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (user.role !== 'worker') throw new HttpError(403, 'Weekly Evangelism reports are for active workers.')
    sendJson(response, 200, { data: await getWorkerEvangelismReport(user.id) })
    return
  }

  if (requestUrl.pathname === '/api/v1/worker/evangelism-report' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    if (user.role !== 'worker') throw new HttpError(403, 'Weekly Evangelism reports are for active workers.')
    sendJson(response, 201, {
      data: await saveWorkerEvangelismReport(await readJsonBody(request), user.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/departments/mine' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker'].includes(user.role)) {
      throw new HttpError(403, 'Department workspaces are available to members and workers.')
    }
    sendJson(response, 200, { data: await listMyDepartmentWorkspaces(user.id) })
    return
  }

  const departmentOperations = requestUrl.pathname.match(
    /^\/api\/v1\/departments\/([0-9a-f-]{36})\/operations$/i,
  )
  if (departmentOperations && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, {
      data: await listDepartmentOperations(
        departmentOperations[1],
        requestUrl.searchParams.get('menuItem') || '',
        user.id,
      ),
    })
    return
  }
  if (departmentOperations && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 201, {
      data: await createDepartmentOperation(
        departmentOperations[1],
        await readJsonBody(request, 16_000),
        user.id,
      ),
    })
    return
  }

  const departmentOperation = requestUrl.pathname.match(
    /^\/api\/v1\/departments\/([0-9a-f-]{36})\/operations\/([0-9a-f-]{36})$/i,
  )
  if (departmentOperation && request.method === 'PATCH') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, {
      data: await updateDepartmentOperation(
        departmentOperation[1],
        departmentOperation[2],
        await readJsonBody(request, 16_000),
        user.id,
      ),
    })
    return
  }
  if (departmentOperation && request.method === 'DELETE') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, {
      data: await deleteDepartmentOperation(
        departmentOperation[1],
        departmentOperation[2],
        user.id,
      ),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/departments/managed' && request.method === 'GET') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker'].includes(user.role)) {
      throw new HttpError(403, 'Department controls are available to member and worker Heads of Department.')
    }
    sendJson(response, 200, { data: await listManagedDepartments(user.id) })
    return
  }

  const departmentAffiliation = requestUrl.pathname.match(
    /^\/api\/v1\/departments\/([0-9a-f-]{36})\/affiliations\/([0-9a-f-]{36})$/i,
  )
  if (departmentAffiliation && request.method === 'PATCH') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker'].includes(user.role)) {
      throw new HttpError(403, 'Only a department Head can review affiliation requests.')
    }
    const body = await readJsonBody(request)
    sendJson(response, 200, {
      data: await reviewWorkerAffiliationRequest(
        departmentAffiliation[2],
        body.decision,
        user.id,
      ),
    })
    return
  }

  const managedDepartmentMember = requestUrl.pathname.match(
    /^\/api\/v1\/departments\/([0-9a-f-]{36})\/members\/([0-9a-f-]{36})$/i,
  )
  if (managedDepartmentMember && request.method === 'PATCH') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker'].includes(user.role)) {
      throw new HttpError(403, 'Only a department Head can manage department positions.')
    }
    const body = await readJsonBody(request)
    sendJson(response, 200, {
      data: await updateManagedDepartmentMember(
        managedDepartmentMember[1],
        managedDepartmentMember[2],
        body.position,
        user.id,
      ),
    })
    return
  }
  if (managedDepartmentMember && request.method === 'DELETE') {
    const user = await requireAuthenticatedUser(request)
    if (!['member', 'worker'].includes(user.role)) {
      throw new HttpError(403, 'Only a department Head can manage department members.')
    }
    sendJson(response, 200, {
      data: await removeManagedDepartmentMember(
        managedDepartmentMember[1],
        managedDepartmentMember[2],
        user.id,
      ),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/gallery' && request.method === 'GET') {
    const profileId = await requireMember(request)
    sendJson(response, 200, { data: await listMemberGalleryPhotos(profileId) })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/gallery/upload-url' && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createMemberGalleryUploadUrl(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/profile/gallery' && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createMemberGalleryPhoto(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/service-photos' && request.method === 'GET') {
    const profileId = await requireMember(request)
    sendJson(response, 200, { data: await listServicePhotos(profileId) })
    return
  }

  if (requestUrl.pathname === '/api/v1/service-photos/saved' && request.method === 'GET') {
    const profileId = await requireMember(request)
    const gallery = await listServicePhotos(profileId, { savedOnly: true })
    sendJson(response, 200, { data: gallery.photos })
    return
  }

  if (requestUrl.pathname === '/api/v1/service-photos/upload-url' && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createServicePhotoUploadUrl(await readJsonBody(request), profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/service-photos' && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 201, {
      data: await createServicePhoto(await readJsonBody(request), profileId),
    })
    return
  }

  const savedServicePhoto = requestUrl.pathname.match(
    /^\/api\/v1\/service-photos\/([0-9a-f-]{36})\/save$/i,
  )
  if (savedServicePhoto && request.method === 'POST') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await saveServicePhoto(savedServicePhoto[1], profileId),
    })
    return
  }
  if (savedServicePhoto && request.method === 'DELETE') {
    const profileId = await requireMember(request)
    sendJson(response, 200, {
      data: await removeSavedServicePhoto(savedServicePhoto[1], profileId),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/live-stream' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: await getPublicLiveStream() }, 10)
    return
  }

  if (requestUrl.pathname === '/api/v1/offering/status' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: getOfferingSetupStatus() }, 60)
    return
  }

  if (requestUrl.pathname === '/api/v1/offering/accounts' && request.method === 'GET') {
    sendPublicJson(response, 200, { data: await listOfferingAccounts() }, 60)
    return
  }

  if (requestUrl.pathname === '/api/v1/offering/banks' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listPaystackBanks() })
    return
  }

  if (requestUrl.pathname === '/api/v1/offering/verify-account' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await resolvePaystackAccount(await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/offering/accounts' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listAdminOfferingAccounts() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/offering/accounts' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await saveOfferingAccount(await readJsonBody(request)),
    })
    return
  }

  const adminOfferingAccount = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/offering\/accounts\/([0-9a-f-]{36})$/i,
  )
  if (adminOfferingAccount && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateOfferingAccount(
        adminOfferingAccount[1],
        await readJsonBody(request),
      ),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/dashboard' && request.method === 'GET') {
    await requireRole(request, 'admin')
    const period = requestUrl.searchParams.get('period') || 'month'
    sendJson(response, 200, { data: await getAdminDashboard(period) })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/birthdays' && request.method === 'GET') {
    if (process.env.CRON_SECRET && isCronAuthorized(request.headers.authorization)) {
      sendJson(response, 200, { data: await sendTodayBirthdayEmails() })
      return
    }
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listAdminBirthdays() })
    return
  }

  if (requestUrl.pathname === '/api/v1/cron/birthday-email' && request.method === 'GET') {
    if (!isCronAuthorized(request.headers.authorization)) {
      throw new HttpError(401, 'A valid cron authorization is required.')
    }
    sendJson(response, 200, { data: await sendTodayBirthdayEmails() })
    return
  }

  if (requestUrl.pathname === '/api/v1/cron/birthday-sms' && request.method === 'GET') {
    if (!isCronAuthorized(request.headers.authorization)) {
      throw new HttpError(401, 'A valid cron authorization is required.')
    }
    sendJson(response, 200, { data: await sendTodayBirthdaySms() })
    return
  }

  if (requestUrl.pathname === '/api/v1/cron/seasonal-sms' && request.method === 'GET') {
    if (!isCronAuthorized(request.headers.authorization)) {
      throw new HttpError(401, 'A valid cron authorization is required.')
    }
    sendJson(response, 200, { data: await sendSeasonalSms() })
    return
  }

  if (requestUrl.pathname === '/api/v1/cron/seasonal-email' && request.method === 'GET') {
    if (!isCronAuthorized(request.headers.authorization)) {
      throw new HttpError(401, 'A valid cron authorization is required.')
    }
    sendJson(response, 200, { data: await sendSeasonalEmail() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/birthday-sms/settings' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getBirthdaySmsSettings() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/birthday-sms/settings' && request.method === 'PUT') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await saveBirthdaySmsSettings(await readJsonBody(request), admin.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/bulk-sms' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getBulkSmsPreview() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/bulk-sms' && request.method === 'POST') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    if (body.confirm !== true) {
      throw new HttpError(400, 'Confirm the all-profile SMS audience before sending.')
    }
    sendJson(response, 200, {
      data: await sendBulkSmsToMembers(body),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/seasonal-email' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getSeasonalEmailPreview() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/seasonal-email' && request.method === 'POST') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    if (body.confirm !== true) {
      throw new HttpError(400, 'Confirm the seasonal email recipients before sending.')
    }
    sendJson(response, 200, {
      data: await sendSeasonalEmail({ expectedRecipientCount: body.expectedRecipientCount }),
    })
    return
  }

  const adminBirthdaySms = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})\/birthday-sms$/i,
  )
  if (adminBirthdaySms && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await sendAdminBirthdaySms(adminBirthdaySms[1]) })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/evangelism-reports' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await listAdminEvangelismReports(requestUrl.searchParams.get('weekStart')),
    })
    return
  }

  const adminEvangelismReport = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/evangelism-reports\/([0-9a-f-]{36})$/i,
  )
  if (adminEvangelismReport && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await reviewAdminEvangelismReport(
        adminEvangelismReport[1],
        await readJsonBody(request),
        admin.id,
      ),
    })
    return
  }

  const adminEvangelismSms = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/evangelism-reports\/workers\/([0-9a-f-]{36})\/sms$/i,
  )
  if (adminEvangelismSms && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await sendWorkerReportSms(adminEvangelismSms[1], await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/landing-content' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getLandingContent() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/landing-content' && request.method === 'PUT') {
    const user = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await saveLandingContent(await readJsonBody(request), user.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/landing-media-upload-url' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createLandingMediaUploadUrl(await readJsonBody(request)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/visitor-plans' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listVisitorPlans() })
    return
  }

  const visitorPlan = requestUrl.pathname.match(/^\/api\/v1\/admin\/visitor-plans\/([0-9a-f-]{36})$/i)
  if (visitorPlan && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    sendJson(response, 200, {
      data: await updateVisitorPlanStatus(visitorPlan[1], body.status),
    })
    return
  }

  const visitorPlanReply = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/visitor-plans\/([0-9a-f-]{36})\/reply$/i,
  )
  if (visitorPlanReply && request.method === 'POST') {
    const user = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await replyToVisitorPlan(visitorPlanReply[1], await readJsonBody(request), user.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/members' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await searchAdminMembers(
        requestUrl.searchParams.get('search') || '',
        requestUrl.searchParams.get('limit') || '30',
      ),
    })
    return
  }

  const adminMemberDetails = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})\/details$/i,
  )
  if (adminMemberDetails && ['GET', 'PATCH'].includes(request.method)) {
    await requireRole(request, 'admin')
    if (request.method === 'GET') {
      sendJson(response, 200, {
        data: await getAdminMemberDetails(adminMemberDetails[1], {
          page: requestUrl.searchParams.get('activityPage') || '1',
          limit: requestUrl.searchParams.get('activityLimit') || '10',
        }),
      })
    } else {
      sendJson(response, 200, {
        data: await updateOwnMemberFormSubmission(adminMemberDetails[1], await readJsonBody(request, 128 * 1024)),
      })
    }
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/members/import' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await importAdminMembers(await readJsonBody(request, 128 * 1024)),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/members/import-google-sheet' && request.method === 'POST') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request, 16 * 1024)
    sendJson(response, 200, {
      data: await importGoogleSheetMembers({ dryRun: body.dryRun === true }),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/members/send-welcome-credentials' && request.method === 'POST') {
    const authorization = request.headers.authorization || ''
    const { serviceRoleKey } = getSupabaseConfig()
    if (authorization !== `Bearer ${serviceRoleKey}`) {
      throw new HttpError(403, 'The welcome credential request is not authorized.')
    }
    const body = await readJsonBody(request, 128 * 1024)
    sendJson(response, 200, {
      data: await sendImportedMemberWelcomeEmails(body.records),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/members' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminMember(await readJsonBody(request)),
    })
    return
  }

  const memberPassword = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})\/password$/i,
  )
  if (memberPassword && request.method === 'PUT') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await setAdminMemberPassword(memberPassword[1], await readJsonBody(request), admin.id),
    })
    return
  }

  const memberTemporaryPassword = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})\/temporary-password$/i,
  )
  if (memberTemporaryPassword && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await generateAdminMemberTemporaryPassword(memberTemporaryPassword[1], admin.id),
    })
    return
  }

  const memberPin = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})\/pin$/i,
  )
  if (memberPin && request.method === 'PUT') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await setAdminMemberPin(memberPin[1], await readJsonBody(request), admin.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/member-applications' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listMemberApplications() })
    return
  }

  const memberApplicationReview = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/member-applications\/([0-9a-f-]{36})\/review$/i,
  )
  if (memberApplicationReview && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await reviewMemberApplication(
        memberApplicationReview[1],
        await readJsonBody(request),
        admin.id,
      ),
    })
    return
  }

  const memberProfile = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/members\/([0-9a-f-]{36})$/i,
  )
  if (memberProfile && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateAdminMember(memberProfile[1], await readJsonBody(request), admin.id),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/departments' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listAdminDepartments() })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/departments' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminDepartment(await readJsonBody(request), admin.id),
    })
    return
  }

  const adminDepartment = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/departments\/([0-9a-f-]{36})$/i,
  )
  if (adminDepartment && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateAdminDepartment(adminDepartment[1], await readJsonBody(request)),
    })
    return
  }

  const adminDepartmentAffiliation = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/departments\/([0-9a-f-]{36})\/affiliation-requests\/([0-9a-f-]{36})$/,
  )
  if (adminDepartmentAffiliation && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createWorkerAffiliationRequest(
        adminDepartmentAffiliation[2],
        adminDepartmentAffiliation[1],
        admin.id,
      ),
    })
    return
  }

  const departmentMember = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/departments\/([0-9a-f-]{36})\/members\/([0-9a-f-]{36})$/i,
  )
  if (departmentMember && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await assignDepartmentMember(
        departmentMember[1],
        departmentMember[2],
        await readJsonBody(request),
      ),
    })
    return
  }
  if (departmentMember && request.method === 'DELETE') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await removeDepartmentMember(departmentMember[1], departmentMember[2]),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/ads' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await listAdminAds() })
    return
  }
  if (requestUrl.pathname === '/api/v1/admin/ads' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminAd(await readJsonBody(request), admin.id),
    })
    return
  }

  const adminAd = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/ads\/([0-9a-f-]{36})\/status$/i,
  )
  if (adminAd && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    sendJson(response, 200, { data: await updateAdminAdStatus(adminAd[1], body.status) })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/content' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await listAdminContent(requestUrl.searchParams.get('type') || ''),
    })
    return
  }
  if (requestUrl.pathname === '/api/v1/admin/content' && request.method === 'POST') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createAdminContent(await readJsonBody(request, 64_000), admin.id),
    })
    return
  }

  const adminContentItem = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/content\/([0-9a-f-]{36})$/i,
  )
  if (adminContentItem && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateAdminContent(
        adminContentItem[1],
        await readJsonBody(request, 64_000),
      ),
    })
    return
  }
  if (adminContentItem && request.method === 'DELETE') {
    await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await deleteAdminContent(adminContentItem[1]),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/sermon-upload' && request.method === 'POST') {
    await requireRole(request, 'admin')
    sendJson(response, 201, {
      data: await createSermonUploadUrl(await readJsonBody(request)),
    })
    return
  }

  const adminContent = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/content\/([0-9a-f-]{36})\/status$/i,
  )
  if (adminContent && request.method === 'PATCH') {
    await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    sendJson(response, 200, {
      data: await updateAdminContentStatus(adminContent[1], body.status),
    })
    return
  }

  if (requestUrl.pathname === '/api/v1/admin/live-stream' && request.method === 'GET') {
    await requireRole(request, 'admin')
    sendJson(response, 200, { data: await getAdminLiveStream() })
    return
  }
  if (requestUrl.pathname === '/api/v1/admin/live-stream' && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    sendJson(response, 200, {
      data: await updateAdminLiveStream(await readJsonBody(request), admin.id),
    })
    return
  }
  if (requestUrl.pathname === '/api/v1/live-stream/stop' && request.method === 'POST') {
    const user = await requireAuthenticatedUser(request)
    sendJson(response, 200, { data: await stopLiveStream(user) })
    return
  }

  const businessAdReview = requestUrl.pathname.match(
    /^\/api\/v1\/admin\/business-submissions\/([0-9a-f-]{36})\/status$/i,
  )
  if (businessAdReview && request.method === 'PATCH') {
    const admin = await requireRole(request, 'admin')
    const body = await readJsonBody(request)
    const result = await reviewBusinessAd(businessAdReview[1], body.status, admin.id)
    sendJson(response, 200, { data: result })
    return
  }

  if (requestUrl.pathname === '/api/v1/dashboard' && request.method === 'GET') {
    await getMemberDashboard(response)
    return
  }

  if (requestUrl.pathname === '/api/v1/businesses' && request.method === 'GET') {
    await getBusinesses(requestUrl, response)
    return
  }

  if (requestUrl.pathname === '/api/v1/business-submissions' && request.method === 'POST') {
    const memberId = await requireMember(request)
    await createBusinessSubmission(request, response, readJsonBody, memberId)
    return
  }

  if (
    requestUrl.pathname === '/api/v1/dashboard' ||
    requestUrl.pathname === '/api/v1/businesses' ||
    requestUrl.pathname === '/api/v1/business-submissions' ||
    requestUrl.pathname === '/api/v1/member-applications' ||
    requestUrl.pathname.startsWith('/api/v1/profile') ||
    requestUrl.pathname.startsWith('/api/v1/service-photos') ||
    requestUrl.pathname.startsWith('/api/v1/birthdays') ||
    requestUrl.pathname === '/api/v1/advertisements' ||
    requestUrl.pathname === '/api/v1/content' ||
    requestUrl.pathname.startsWith('/api/v1/bible/') ||
    requestUrl.pathname === '/api/v1/live-stream' ||
    requestUrl.pathname.startsWith('/api/v1/auth/') ||
    requestUrl.pathname.startsWith('/api/v1/admin/')
  ) {
    throw new HttpError(405, 'Method not allowed.')
  }

  sendJson(response, 404, { error: 'Not found.' })
}
