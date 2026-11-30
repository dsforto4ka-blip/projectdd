import { useCallback, useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  buildSubscriptionId,
  createBidDoc,
  createCategorySubscriptionDoc,
  createContractDoc,
  createDisputeDoc,
  createJobDoc,
  createNotificationDoc,
  createReviewDoc,
  deleteCategorySubscriptionDoc,
  deleteJobDoc,
  doesJobExistInFirestore,
  generateId,
  getSubscribersForCategory,
  handleFirestoreError,
  markNotificationReadDoc,
  OperationType,
  sendChatMessageDoc,
  subscribeApprovedJobs,
  subscribeUserCategorySubscriptions,
  updateBidDoc,
  updateCategorySubscriptionEmailDoc,
  updateContractDoc,
  updateDisputeDoc,
  updateJobDoc,
  updateParentConsentStatus,
  updatePublicProfileDoc,
  updateReviewDoc,
  updateUserPrivateDoc,
  upsertChatRoomDoc,
} from '../lib/firestoreService';
import {
  applySevenDayAutoApprove,
  approveMilestoneAndRelease,
  canPerformMarketplaceActions,
  canSubmitTeenBid,
  checkClientRateLimit,
  containsBannedContent,
  formatCurrency,
  fundEscrowBalance,
  requestMilestoneRevision,
  resolveDisputeAmounts,
  sanitizePreHireMessage,
  submitMilestoneDeliverable,
} from '../lib/rules';
import { apiUrl } from '../lib/api';
import { useAppStore } from '../lib/store';
import { useAuth } from './useAuth';
import {
  CATEGORY_LABELS,
  type Bid,
  type CategorySubscription,
  type ChatMessage,
  type ChatRoom,
  type Contract,
  type Dispute,
  type Job,
  type JobCategory,
  type Milestone,
  type NotificationItem,
  type ParentConsentRecord,
  type PublicProfile,
  type Review,
  type UserPrivate,
} from '../types';

export function useMarketplaceData() {
  const { firebaseUser, isAdmin, userPrivate, publicProfile } = useAuth();
  const store = useAppStore();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [bids, setBids] = useState<Bid[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [users, setUsers] = useState<UserPrivate[]>([]);
  const [consents, setConsents] = useState<ParentConsentRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<CategorySubscription[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);

  useEffect(() => {
    const unsub = subscribeApprovedJobs(
      (items) => {
        setJobs(items);
        setLoadingJobs(false);
      },
      () => setLoadingJobs(false)
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setBids([]);
      setContracts([]);
      setDisputes([]);
      setChats([]);
      setReviews([]);
      setNotifications([]);
      setProfiles([]);
      setUsers([]);
      setConsents([]);
      setSubscriptions([]);
      return;
    }

    const unsubs: Array<() => void> = [];

    // Profiles (active or all for admin)
    const profilesQ = isAdmin
      ? collection(db, 'profiles')
      : query(collection(db, 'profiles'), where('accountStatus', '==', 'active'));
    unsubs.push(
      onSnapshot(
        profilesQ,
        (s) => setProfiles(s.docs.map((d) => d.data() as PublicProfile)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'profiles')
      )
    );

    // Reviews
    const reviewsQ = isAdmin
      ? collection(db, 'reviews')
      : query(collection(db, 'reviews'), where('isHidden', '==', false));
    unsubs.push(
      onSnapshot(
        reviewsQ,
        (s) => setReviews(s.docs.map((d) => d.data() as Review)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'reviews')
      )
    );

    // Notifications for user
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('userId', '==', firebaseUser.uid)),
        (s) => setNotifications(s.docs.map((d) => d.data() as NotificationItem)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'notifications')
      )
    );

    // User's category subscriptions
    unsubs.push(
      subscribeUserCategorySubscriptions(firebaseUser.uid, (items) => {
        setSubscriptions(items);
      })
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (s) => setUsers(s.docs.map((d) => d.data() as UserPrivate)),
          (e) => handleFirestoreError(e, OperationType.LIST, 'users')
        ),
        onSnapshot(
          collection(db, 'bids'),
          (s) => setBids(s.docs.map((d) => d.data() as Bid)),
          (e) => handleFirestoreError(e, OperationType.LIST, 'bids')
        ),
        onSnapshot(
          collection(db, 'contracts'),
          (s) => setContracts(s.docs.map((d) => d.data() as Contract)),
          (e) => handleFirestoreError(e, OperationType.LIST, 'contracts')
        ),
        onSnapshot(
          collection(db, 'disputes'),
          (s) => setDisputes(s.docs.map((d) => d.data() as Dispute)),
          (e) => handleFirestoreError(e, OperationType.LIST, 'disputes')
        ),
        onSnapshot(
          collection(db, 'parentConsents'),
          (s) => setConsents(s.docs.map((d) => d.data() as ParentConsentRecord)),
          (e) => handleFirestoreError(e, OperationType.LIST, 'parentConsents')
        )
      );
    } else {
      const uid = firebaseUser.uid;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'bids'), where('freelancerId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as Bid);
            setBids((prev) => [...prev.filter((b) => b.freelancerId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'bids')
        ),
        onSnapshot(
          query(collection(db, 'bids'), where('clientId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as Bid);
            setBids((prev) => [...prev.filter((b) => b.clientId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'bids')
        ),
        onSnapshot(
          query(collection(db, 'contracts'), where('clientId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as Contract);
            setContracts((prev) => [...prev.filter((c) => c.clientId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'contracts')
        ),
        onSnapshot(
          query(collection(db, 'contracts'), where('freelancerId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as Contract);
            setContracts((prev) => [...prev.filter((c) => c.freelancerId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'contracts')
        ),
        onSnapshot(
          query(collection(db, 'disputes'), where('clientId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as Dispute);
            setDisputes((prev) => [...prev.filter((d) => d.clientId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'disputes')
        ),
        onSnapshot(
          query(collection(db, 'disputes'), where('freelancerId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as Dispute);
            setDisputes((prev) => [...prev.filter((d) => d.freelancerId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'disputes')
        ),
        onSnapshot(
          query(collection(db, 'chats'), where('clientId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as ChatRoom);
            setChats((prev) => [...prev.filter((c) => c.clientId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'chats')
        ),
        onSnapshot(
          query(collection(db, 'chats'), where('freelancerId', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as ChatRoom);
            setChats((prev) => [...prev.filter((c) => c.freelancerId !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'chats')
        ),
        onSnapshot(
          query(collection(db, 'parentConsents'), where('teenUid', '==', uid)),
          (s) => {
            const mine = s.docs.map((d) => d.data() as ParentConsentRecord);
            setConsents((prev) => [...prev.filter((c) => c.teenUid !== uid), ...mine]);
          },
          (e) => handleFirestoreError(e, OperationType.LIST, 'parentConsents')
        )
      );

      if (firebaseUser.email) {
        const cleanEmail = firebaseUser.email.toLowerCase();
        unsubs.push(
          onSnapshot(
            query(collection(db, 'parentConsents'), where('parentEmail', '==', cleanEmail)),
            (s) => {
              const mine = s.docs.map((d) => d.data() as ParentConsentRecord);
              setConsents((prev) => [...prev.filter((c) => c.parentEmail !== cleanEmail), ...mine]);
            },
            (e) => handleFirestoreError(e, OperationType.LIST, 'parentConsents')
          )
        );
      }
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [firebaseUser, isAdmin]);

  // Sync user's category subscriptions to backend for email alerts
  const syncSubscriptionsToServer = useCallback(
    async (categories: JobCategory[], emailEnabled: boolean): Promise<{ emailDeliveryConfigured?: boolean }> => {
      if (!firebaseUser) return {};
      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await fetch(apiUrl('/api/subscriptions/sync'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ categories, emailEnabled }),
        });
        if (!res.ok) return {};
        return (await res.json()) as { emailDeliveryConfigured?: boolean };
      } catch {
        return {};
      }
    },
    [firebaseUser]
  );

  // ---------------- Actions ----------------

  const assertActive = () => {
    if (!firebaseUser || !userPrivate) throw new Error('Сначала войдите в аккаунт.');
    const check = canPerformMarketplaceActions(userPrivate.accountStatus, userPrivate.isBanned);
    if (!check.allowed) throw new Error(check.reason || 'Действие недоступно.');
  };

  const toggleCategorySubscription = async (category: JobCategory) => {
    if (!firebaseUser || !userPrivate) {
      throw new Error('Войдите в аккаунт, чтобы подписаться на категорию.');
    }
    const existing = subscriptions.find((s) => s.category === category);
    const currentEmailEnabled =
      subscriptions.length > 0 ? subscriptions.some((s) => s.emailEnabled) : true;
    const categoryLabel = CATEGORY_LABELS[category] || category;

    if (existing) {
      await deleteCategorySubscriptionDoc(existing.id);
      const nextCategories = subscriptions
        .filter((s) => s.category !== category)
        .map((s) => s.category);
      await syncSubscriptionsToServer(nextCategories, currentEmailEnabled);
      store.pushToast('info', `Подписка на категорию «${categoryLabel}» отменена.`);
    } else {
      const sub: CategorySubscription = {
        id: buildSubscriptionId(firebaseUser.uid, category),
        userId: firebaseUser.uid,
        category,
        emailEnabled: currentEmailEnabled,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await createCategorySubscriptionDoc(sub);
      const nextCategories = Array.from(
        new Set([...subscriptions.map((s) => s.category), category])
      );
      const syncRes = await syncSubscriptionsToServer(nextCategories, currentEmailEnabled);
      store.pushToast(
        'success',
        syncRes.emailDeliveryConfigured === false
          ? `Вы подписались на «${categoryLabel}» (уведомления на сайте включены).`
          : `Вы подписались на «${categoryLabel}» — уведомления придут на сайт и на почту.`
      );
    }
  };

  const setCategoryEmailAlerts = async (enabled: boolean) => {
    if (!firebaseUser || !userPrivate) {
      throw new Error('Войдите в аккаунт, чтобы изменить настройки уведомлений.');
    }
    await Promise.all(
      subscriptions.map((sub) => updateCategorySubscriptionEmailDoc(sub.id, enabled))
    );
    await syncSubscriptionsToServer(
      subscriptions.map((s) => s.category),
      enabled
    );
    store.pushToast(
      'success',
      enabled
        ? 'Почтовые уведомления о новых заказах включены.'
        : 'Почтовые уведомления отключены (уведомления на сайте сохранены).'
    );
  };

  const toggleSavedJob = async (jobId: string) => {
    if (!firebaseUser || !userPrivate) {
      throw new Error('Войдите в аккаунт, чтобы сохранять заказы в избранное.');
    }
    const current = Array.isArray(userPrivate.savedJobIds) ? userPrivate.savedJobIds : [];
    const exists = current.includes(jobId);
    const next = exists ? current.filter((id) => id !== jobId) : [jobId, ...current].slice(0, 100);
    await updateUserPrivateDoc(firebaseUser.uid, { savedJobIds: next });
    store.pushToast(
      'info',
      exists ? 'Заказ убран из избранного.' : 'Заказ сохранён в избранное.'
    );
  };

  const postJob = async (input: {
    title: string;
    description: string;
    category: Job['category'];
    budgetType: Job['budgetType'];
    budgetMin: number;
    budgetMax: number;
    level: Job['level'];
    deadline: string;
  }): Promise<Job> => {
    assertActive();
    if (!firebaseUser || !userPrivate || userPrivate.role !== 'client') {
      throw new Error('Переключитесь в режим «Заказчик», чтобы опубликовать заказ.');
    }

    const rate = checkClientRateLimit(store.jobTimestamps, 5, 60 * 60 * 1000);
    if (!rate.allowed) {
      throw new Error(`Слишком много публикаций подряд. Повторите через ${rate.retryAfterSeconds} сек.`);
    }
    store.recordActionTimestamp('job', rate.nextTimestamps);

    const safetyCheck = containsBannedContent(`${input.title} ${input.description}`);
    if (safetyCheck.flagged) {
      throw new Error(`Заказ отклонён фильтром безопасности (запрещённое слово: «${safetyCheck.matchedWord}»).`);
    }

    if (!Number.isFinite(input.budgetMin) || input.budgetMin < 100 || input.budgetMin > 500000) {
      throw new Error('Минимальный бюджет должен быть от 100 до 500 000 ₽.');
    }
    if (!Number.isFinite(input.budgetMax) || input.budgetMax < input.budgetMin || input.budgetMax > 500000) {
      throw new Error('Максимальный бюджет должен быть не меньше минимального и до 500 000 ₽.');
    }

    const job: Job = {
      id: generateId('job'),
      clientId: userPrivate.uid,
      clientName: userPrivate.displayName.slice(0, 80),
      clientVerified: userPrivate.idVerified || userPrivate.emailVerified,
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 4000),
      category: input.category,
      budgetType: input.budgetType,
      budgetMin: input.budgetMin,
      budgetMax: Math.max(input.budgetMin, input.budgetMax),
      level: input.level,
      deadline: input.deadline.slice(0, 40),
      attachments: [],
      status: 'open',
      moderationStatus: 'approved',
      bidCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await createJobDoc(job);

    // Notify subscribers on the website (Firestore) and by email (server)
    const categoryLabel = CATEGORY_LABELS[job.category] || job.category;
    const subscribers = await getSubscribersForCategory(job.category);
    const otherSubscribers = subscribers.filter((sub) => sub.userId !== userPrivate.uid);

    await Promise.allSettled(
      otherSubscribers.map((sub) =>
        createNotificationDoc({
          id: generateId('notif'),
          userId: sub.userId,
          title: `Новый заказ · ${categoryLabel}`,
          body: `${job.title} (${job.budgetMin.toLocaleString('ru-RU')}–${formatCurrency(job.budgetMax)})`.slice(
            0,
            295
          ),
          link: `/jobs/${job.id}`,
          read: false,
          createdAt: new Date().toISOString(),
        })
      )
    );

    try {
      const idToken = await firebaseUser.getIdToken();
      await fetch(apiUrl('/api/notifications/new-job'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          jobId: job.id,
          title: job.title,
          category: job.category,
          budgetMin: job.budgetMin,
          budgetMax: job.budgetMax,
          budgetType: job.budgetType,
          clientName: job.clientName,
        }),
      });
    } catch {
      // Email dispatch is best-effort; site notifications are already saved.
    }

    store.pushToast('success', 'Заказ опубликован на бирже VibeWorking.');
    return job;
  };

  const updateJobStatus = async (job: Job, nextStatus: 'open' | 'closed') => {
    assertActive();
    if (!userPrivate || (userPrivate.uid !== job.clientId && !isAdmin)) {
      throw new Error('Управлять заказом может только его автор.');
    }
    await updateJobDoc(job.id, { status: nextStatus });
    store.pushToast(
      'info',
      nextStatus === 'closed' ? 'Заказ закрыт для новых откликов.' : 'Заказ снова открыт для откликов.'
    );
  };

  const deleteJob = async (job: Job) => {
    assertActive();
    if (!userPrivate || (userPrivate.uid !== job.clientId && !isAdmin)) {
      throw new Error('Удалить заказ может только его автор.');
    }
    await deleteJobDoc(job.id);
    store.pushToast('info', 'Заказ удалён с биржи.');
  };

  const submitBid = async (input: {
    job: Job;
    amount: number;
    deliveryDays: number;
    coverLetter: string;
    portfolioLinks: string[];
  }): Promise<Bid> => {
    assertActive();
    if (!firebaseUser || !userPrivate || userPrivate.role !== 'freelancer') {
      throw new Error('Переключитесь в режим «Исполнитель» в профиле, чтобы откликнуться.');
    }
    if (input.job.clientId === userPrivate.uid) {
      throw new Error('Нельзя откликнуться на собственный заказ.');
    }
    if (!Number.isFinite(input.amount) || input.amount < 100 || input.amount > 500000) {
      throw new Error('Ставка должна быть от 100 до 500 000 ₽.');
    }
    if (!Number.isFinite(input.deliveryDays) || input.deliveryDays < 1 || input.deliveryDays > 180) {
      throw new Error('Срок выполнения должен быть от 1 до 180 дней.');
    }

    const rate = checkClientRateLimit(store.bidTimestamps, 5, 10 * 60 * 1000);
    if (!rate.allowed) {
      throw new Error(`Слишком много откликов за короткое время. Подождите ${rate.retryAfterSeconds} сек.`);
    }
    store.recordActionTimestamp('bid', rate.nextTimestamps);

    const activeBidsCount = bids.filter(
      (b) => b.freelancerId === userPrivate.uid && (b.status === 'pending' || b.status === 'interviewing')
    ).length;
    const bidCap = canSubmitTeenBid(activeBidsCount);
    if (!bidCap.allowed) {
      throw new Error(bidCap.reason);
    }

    const safety = containsBannedContent(input.coverLetter);
    if (safety.flagged) {
      throw new Error(`Отклик заблокирован фильтром безопасности («${safety.matchedWord}»).`);
    }

    const sanitizedLetter = sanitizePreHireMessage(input.coverLetter, false);
    const finalCoverLetter = sanitizedLetter.sanitizedText.trim().slice(0, 2000);
    if (!finalCoverLetter) {
      throw new Error('Напишите сопроводительное письмо перед отправкой.');
    }

    const bid: Bid = {
      id: generateId('bid'),
      jobId: input.job.id,
      jobTitle: input.job.title.slice(0, 140),
      clientId: input.job.clientId,
      freelancerId: userPrivate.uid,
      freelancerName: userPrivate.displayName.slice(0, 80),
      freelancerRating: Math.min(5, Math.max(0, publicProfile?.rating || 0)),
      amount: input.amount,
      deliveryDays: input.deliveryDays,
      coverLetter: finalCoverLetter,
      portfolioLinks: input.portfolioLinks.filter((l) => l.trim().length > 0).slice(0, 5),
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const notif: NotificationItem = {
      id: generateId('notif'),
      userId: input.job.clientId,
      title: 'Новый отклик на заказ',
      body: `${userPrivate.displayName} предложил(а) ${formatCurrency(input.amount)} за «${input.job.title}».`.slice(0, 295),
      link: `/jobs/${input.job.id}`.slice(0, 200),
      read: false,
      createdAt: new Date().toISOString(),
    };

    const jobExists = await doesJobExistInFirestore(input.job.id);
    if (!jobExists) {
      throw new Error('Заказ уже удалён или недоступен.');
    }
    await createBidDoc(bid);
    await createNotificationDoc(notif);

    store.pushToast(
      sanitizedLetter.wasFiltered ? 'info' : 'success',
      sanitizedLetter.wasFiltered
        ? 'Отклик отправлен! Контакты скрыты до найма для защиты несовершеннолетних.'
        : 'Отклик успешно отправлен.'
    );
    return bid;
  };

  const inviteToInterview = async (bid: Bid): Promise<ChatRoom> => {
    assertActive();
    const roomId = `chat_${bid.jobId}_${bid.freelancerId}`;
    const existingRoom = chats.find((c) => c.id === roomId);
    const room: ChatRoom = existingRoom || {
      id: roomId,
      jobId: bid.jobId,
      jobTitle: bid.jobTitle,
      contractId: '',
      clientId: bid.clientId,
      clientName: userPrivate?.displayName || 'Заказчик',
      freelancerId: bid.freelancerId,
      freelancerName: bid.freelancerName,
      isHired: false,
      lastMessage: 'Начато обсуждение отклика',
      updatedAt: new Date().toISOString(),
    };

    await updateBidDoc(bid.id, { status: 'interviewing' });
    await upsertChatRoomDoc(room);
    store.pushToast('success', `Чат для обсуждения с ${bid.freelancerName} открыт.`);
    return room;
  };

  const hireFreelancer = async (job: Job, bid: Bid, milestonesInput: Milestone[]): Promise<Contract> => {
    assertActive();
    if (!userPrivate || userPrivate.uid !== job.clientId) {
      throw new Error('Нанять исполнителя может только автор заказа.');
    }
    const totalAmount = milestonesInput.reduce((sum, m) => sum + m.amount, 0);
    const contract: Contract = {
      id: generateId('contract'),
      jobId: job.id,
      jobTitle: job.title,
      clientId: job.clientId,
      clientName: job.clientName,
      freelancerId: bid.freelancerId,
      freelancerName: bid.freelancerName,
      totalAmount,
      escrowFunded: false,
      escrowBalance: 0,
      releasedAmount: 0,
      milestones: milestonesInput,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const roomId = `chat_${job.id}_${bid.freelancerId}`;
    const existingRoom = chats.find((c) => c.id === roomId);
    const room: ChatRoom = {
      id: roomId,
      jobId: job.id,
      jobTitle: existingRoom ? existingRoom.jobTitle : job.title.slice(0, 140),
      contractId: contract.id,
      clientId: job.clientId,
      clientName: existingRoom ? existingRoom.clientName : job.clientName.slice(0, 80),
      freelancerId: bid.freelancerId,
      freelancerName: existingRoom ? existingRoom.freelancerName : bid.freelancerName.slice(0, 80),
      isHired: true,
      lastMessage: 'Договор создан! Зарезервируйте оплату на защищённом счёте для старта работ.',
      updatedAt: new Date().toISOString(),
    };

    const notif: NotificationItem = {
      id: generateId('notif'),
      userId: bid.freelancerId,
      title: 'Вас выбрали исполнителем!',
      body: `${job.clientName} нанял(а) вас на заказ «${job.title}».`,
      link: `/contracts/${contract.id}`,
      read: false,
      createdAt: new Date().toISOString(),
    };

    await createContractDoc(contract);
    await updateBidDoc(bid.id, { status: 'hired' });
    await updateJobDoc(job.id, { status: 'in_progress' });
    await upsertChatRoomDoc(room);
    await createNotificationDoc(notif);

    store.pushToast(
      'success',
      `Договор с ${bid.freelancerName} создан. Зарезервируйте оплату на защищённом счёте для начала работы.`
    );
    return contract;
  };

  const fundContract = async (contract: Contract) => {
    assertActive();
    if (!userPrivate || userPrivate.uid !== contract.clientId) {
      throw new Error('Зарезервировать средства может только заказчик.');
    }
    const { nextWalletBalance, nextEscrowBalance } = fundEscrowBalance(
      userPrivate.walletBalance,
      contract.totalAmount,
      contract.escrowFunded
    );

    await updateUserPrivateDoc(userPrivate.uid, {
      walletBalance: nextWalletBalance,
      escrowHeld: Number((userPrivate.escrowHeld + nextEscrowBalance).toFixed(2)),
    });
    await updateContractDoc(contract.id, {
      escrowFunded: true,
      escrowBalance: nextEscrowBalance,
    });
    store.pushToast('success', `${formatCurrency(nextEscrowBalance)} надёжно зарезервированы на защищённом счёте.`);
  };

  const submitMilestone = async (
    contract: Contract,
    milestoneId: string,
    deliverableUrl: string,
    deliverableNote: string
  ) => {
    assertActive();
    if (!userPrivate || userPrivate.uid !== contract.freelancerId) {
      throw new Error('Сдать работу по этапу может только назначенный исполнитель.');
    }
    const nextMilestones = submitMilestoneDeliverable(
      contract.milestones,
      milestoneId,
      deliverableUrl,
      deliverableNote
    );

    const notif: NotificationItem = {
      id: generateId('notif'),
      userId: contract.clientId,
      title: 'Сдана работа по этапу',
      body: `${contract.freelancerName} отправил(а) результат по заказу «${contract.jobTitle}».`,
      link: `/contracts/${contract.id}`,
      read: false,
      createdAt: new Date().toISOString(),
    };

    await updateContractDoc(contract.id, { milestones: nextMilestones });
    await createNotificationDoc(notif);
    store.pushToast('success', 'Результат отправлен заказчику на проверку.');
  };

  const approveMilestone = async (contract: Contract, milestoneId: string) => {
    assertActive();
    if (!userPrivate || userPrivate.uid !== contract.clientId) {
      throw new Error('Принять этап может только заказчик.');
    }
    const result = approveMilestoneAndRelease(
      contract.milestones,
      milestoneId,
      contract.escrowFunded,
      contract.escrowBalance,
      contract.releasedAmount
    );

    const nextStatus = result.contractCompleted ? 'completed' : contract.status;

    const notif: NotificationItem = {
      id: generateId('notif'),
      userId: contract.freelancerId,
      title: 'Этап принят и оплачен',
      body: `${contract.clientName} принял(а) этап по заказу «${contract.jobTitle}».`,
      link: `/contracts/${contract.id}`,
      read: false,
      createdAt: new Date().toISOString(),
    };

    await updateContractDoc(contract.id, {
      milestones: result.milestones,
      escrowBalance: result.nextEscrowBalance,
      releasedAmount: result.nextReleasedAmount,
      status: nextStatus,
    });
    await createNotificationDoc(notif);

    store.pushToast('success', 'Этап принят! Средства с защищённого счёта переведены исполнителю.');
  };

  const requestRevision = async (contract: Contract, milestoneId: string, feedback: string) => {
    assertActive();
    if (!userPrivate || userPrivate.uid !== contract.clientId) {
      throw new Error('Запросить доработку может только заказчик.');
    }
    const nextMilestones = requestMilestoneRevision(contract.milestones, milestoneId, feedback);
    await updateContractDoc(contract.id, { milestones: nextMilestones });
    store.pushToast('info', 'Комментарий на доработку отправлен исполнителю.');
  };

  const runSevenDayAutoApproveCheck = async (contract: Contract) => {
    const res = applySevenDayAutoApprove(
      contract.milestones,
      contract.escrowFunded,
      contract.escrowBalance,
      contract.releasedAmount
    );
    if (res.autoApprovedCount === 0) {
      store.pushToast('info', 'Пока нет этапов, ожидающих проверки более 7 дней.');
      return;
    }
    const nextStatus = res.contractCompleted ? 'completed' : contract.status;
    await updateContractDoc(contract.id, {
      milestones: res.milestones,
      escrowBalance: res.nextEscrowBalance,
      releasedAmount: res.nextReleasedAmount,
      status: nextStatus,
    });
    store.pushToast('success', `Автоподтверждено этапов по 7-дневной защите исполнителя: ${res.autoApprovedCount}.`);
  };

  const openDispute = async (contract: Contract, reason: string, description: string, evidenceUrl: string) => {
    assertActive();
    if (!userPrivate) throw new Error('Требуется вход в аккаунт.');
    const dispute: Dispute = {
      id: generateId('dispute'),
      contractId: contract.id,
      jobTitle: contract.jobTitle,
      clientId: contract.clientId,
      freelancerId: contract.freelancerId,
      openedBy: userPrivate.uid,
      reason: reason.trim(),
      description: description.trim(),
      evidenceUrls: evidenceUrl.trim() ? [evidenceUrl.trim()] : [],
      status: 'open',
      resolution: 'none',
      adminNote: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await createDisputeDoc(dispute);
    await updateContractDoc(contract.id, { status: 'disputed' });
    store.pushToast('info', 'Спор открыт и передан в службу безопасности VibeWorking.');
  };

  const resolveDispute = async (
    dispute: Dispute,
    resolution: 'release_freelancer' | 'refund_client' | 'split_50_50',
    adminNote: string
  ) => {
    if (!isAdmin) throw new Error('Требуются права администратора.');
    const targetContract = contracts.find((c) => c.id === dispute.contractId);
    if (targetContract) {
      const amounts = resolveDisputeAmounts(
        targetContract.escrowBalance,
        targetContract.releasedAmount,
        resolution
      );
      await updateContractDoc(targetContract.id, {
        escrowBalance: amounts.nextEscrowBalance,
        releasedAmount: amounts.nextReleasedAmount,
        status: 'resolved',
      });
    }

    await updateDisputeDoc(dispute.id, {
      status: 'resolved',
      resolution,
      adminNote: adminNote.trim(),
    });
    store.pushToast('success', 'Спор урегулирован, средства на защищённом счёте распределены.');
  };

  const sendMessage = async (
    room: ChatRoom,
    rawText: string,
    attachment?: { name: string; url: string }
  ) => {
    assertActive();
    if (!userPrivate) throw new Error('Требуется вход в аккаунт.');
    const rate = checkClientRateLimit(store.messageTimestamps, 20, 60 * 1000);
    if (!rate.allowed) {
      throw new Error(`Слишком частая отправка сообщений. Подождите ${rate.retryAfterSeconds} сек.`);
    }
    store.recordActionTimestamp('message', rate.nextTimestamps);

    const safety = containsBannedContent(rawText);
    if (safety.flagged) {
      throw new Error(`Сообщение заблокировано фильтром безопасности («${safety.matchedWord}»).`);
    }

    const filtered = sanitizePreHireMessage(rawText, room.isHired);
    const msg: ChatMessage = {
      id: generateId('msg'),
      chatId: room.id,
      senderId: userPrivate.uid,
      senderName: userPrivate.displayName,
      text: filtered.sanitizedText,
      attachmentName: attachment?.name || '',
      attachmentUrl: attachment?.url || '',
      wasFiltered: filtered.wasFiltered,
      createdAt: new Date().toISOString(),
    };

    const recipientId = userPrivate.uid === room.clientId ? room.freelancerId : room.clientId;
    const notif: NotificationItem = {
      id: generateId('notif'),
      userId: recipientId,
      title: `Сообщение от ${userPrivate.displayName}`,
      body: filtered.sanitizedText.slice(0, 120),
      link: `/messages?chat=${room.id}`,
      read: false,
      createdAt: new Date().toISOString(),
    };

    await sendChatMessageDoc(msg);
    await createNotificationDoc(notif);

    if (filtered.wasFiltered && filtered.reason) {
      store.pushToast('info', filtered.reason);
    }
  };

  const submitReview = async (input: {
    contract: Contract;
    rating: number;
    communication: number;
    qualityOrClarity: number;
    timeliness: number;
    comment: string;
  }) => {
    assertActive();
    if (!userPrivate) throw new Error('Требуется вход в аккаунт.');
    const targetUserId =
      userPrivate.uid === input.contract.clientId
        ? input.contract.freelancerId
        : input.contract.clientId;

    const review: Review = {
      id: generateId('rev'),
      contractId: input.contract.id,
      authorId: userPrivate.uid,
      authorName: userPrivate.displayName,
      targetUserId,
      authorRole: userPrivate.uid === input.contract.clientId ? 'client' : 'freelancer',
      rating: input.rating,
      subRatings: {
        communication: input.communication,
        qualityOrClarity: input.qualityOrClarity,
        timeliness: input.timeliness,
      },
      comment: input.comment.trim(),
      replyText: '',
      isHidden: false,
      createdAt: new Date().toISOString(),
    };

    await createReviewDoc(review);
    store.pushToast('success', 'Отзыв опубликован! Спасибо за вклад в доверие сообщества.');
  };

  const replyToReview = async (review: Review, replyText: string) => {
    assertActive();
    if (!userPrivate || userPrivate.uid !== review.targetUserId) {
      throw new Error('Ответить на отзыв может только его получатель.');
    }
    if (review.replyText) {
      throw new Error('На отзыв можно ответить только один раз.');
    }
    await updateReviewDoc(review.id, { replyText: replyText.trim() });
    store.pushToast('success', 'Ответ опубликован.');
  };

  const markNotificationRead = async (id: string) => {
    if (!firebaseUser) return;
    await markNotificationReadDoc(id);
  };

  const markAllNotificationsRead = async () => {
    if (!firebaseUser) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    await Promise.allSettled(unread.map((n) => markNotificationReadDoc(n.id)));
  };

  const saveProfileEdits = async (patch: Partial<PublicProfile>) => {
    if (!firebaseUser || !userPrivate) throw new Error('Требуется вход в аккаунт.');
    const safePatch: Partial<PublicProfile> = {
      ...patch,
      ...(patch.bio !== undefined ? { bio: patch.bio.slice(0, 500) } : {}),
      ...(patch.skills !== undefined ? { skills: patch.skills.slice(0, 15) } : {}),
      ...(patch.portfolio !== undefined ? { portfolio: patch.portfolio.slice(0, 12) } : {}),
      ...(patch.timezone !== undefined ? { timezone: patch.timezone.slice(0, 64) } : {}),
    };
    await updatePublicProfileDoc(userPrivate.uid, safePatch);
    store.pushToast('success', 'Профиль обновлён.');
  };

  const setConsentDecision = async (consent: ParentConsentRecord, decision: 'approved' | 'revoked') => {
    if (!firebaseUser) throw new Error('Войдите в аккаунт родителя, чтобы подтвердить согласие.');
    await updateParentConsentStatus(consent.id, consent.teenUid, decision);
    store.pushToast(
      decision === 'approved' ? 'success' : 'info',
      decision === 'approved'
        ? `Согласие родителя для ${consent.teenName} подтверждено. Аккаунт активирован!`
        : `Согласие родителя для ${consent.teenName} отозвано. Аккаунт приостановлен.`
    );
  };

  // Admin moderation helpers
  const adminToggleUserBan = async (targetUser: UserPrivate) => {
    if (!isAdmin || !firebaseUser) return;
    const nextBanned = !targetUser.isBanned;
    const nextStatus = nextBanned ? 'banned' : 'active';
    await updateUserPrivateDoc(targetUser.uid, { isBanned: nextBanned, accountStatus: nextStatus });
    await updatePublicProfileDoc(targetUser.uid, { accountStatus: nextStatus });
    store.pushToast('info', `${targetUser.displayName}: ${nextBanned ? 'заблокирован' : 'разблокирован'}.`);
  };

  const adminManualVerifyUser = async (targetUser: UserPrivate) => {
    if (!isAdmin || !firebaseUser) return;
    await updateUserPrivateDoc(targetUser.uid, { idVerified: true, accountStatus: 'active' });
    await updatePublicProfileDoc(targetUser.uid, { idVerified: true, accountStatus: 'active' });
    store.pushToast('success', `${targetUser.displayName} прошёл(ла) ручную проверку.`);
  };

  const adminModerateJob = async (job: Job, decision: 'approved' | 'rejected') => {
    if (!isAdmin || !firebaseUser) return;
    const nextStatus = decision === 'rejected' ? 'rejected' : 'open';
    await updateJobDoc(job.id, { moderationStatus: decision, status: nextStatus });
    store.pushToast('info', `Заказ «${job.title}»: ${decision === 'approved' ? 'одобрен' : 'отклонён'}.`);
  };

  const adminToggleReviewVisibility = async (review: Review) => {
    if (!isAdmin || !firebaseUser) return;
    await updateReviewDoc(review.id, { isHidden: !review.isHidden });
    store.pushToast('info', review.isHidden ? 'Отзыв восстановлен.' : 'Отзыв скрыт модератором.');
  };

  return {
    loadingJobs,
    jobs,
    bids,
    contracts,
    disputes,
    chats,
    reviews,
    notifications,
    profiles,
    users,
    consents,
    subscriptions,
    toggleCategorySubscription,
    setCategoryEmailAlerts,
    toggleSavedJob,
    postJob,
    updateJobStatus,
    deleteJob,
    submitBid,
    inviteToInterview,
    hireFreelancer,
    fundContract,
    submitMilestone,
    approveMilestone,
    requestRevision,
    runSevenDayAutoApproveCheck,
    openDispute,
    resolveDispute,
    sendMessage,
    submitReview,
    replyToReview,
    markNotificationRead,
    markAllNotificationsRead,
    saveProfileEdits,
    setConsentDecision,
    adminToggleUserBan,
    adminManualVerifyUser,
    adminModerateJob,
    adminToggleReviewVisibility,
  };
}
