import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, ShieldCheck, Lock, MessageSquareWarning, Star, BellRing } from 'lucide-react';
import { useMarketplaceData } from '../hooks/useMarketplaceData';
import heroStudioImg from '../assets/images/hero_vibeworking_studio_1795010353849.jpg';
import { AGE_GROUP_LABELS } from '../types';
import { JobCard } from '../components/JobCard';
import { Avatar } from '../components/Avatar';
import { EASE_OUT_EXPO, StaggerContainer, StaggerItem } from '../components/MotionPrimitives';

export function LandingPage() {
  const { jobs, profiles } = useMarketplaceData();
  const featuredJobs = jobs.filter((j) => j.status === 'open').slice(0, 3);
  const featuredCreators = profiles.filter((p) => p.role === 'freelancer').slice(0, 2);

  return (
    <div>
      {/* Hero Split */}
      <section className="bg-white dark:bg-dark-canvas border-b border-neutral-200 dark:border-dark-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <StaggerContainer className="lg:col-span-7 flex flex-col justify-center" stagger={0.045}>
              <StaggerItem>
                <p className="text-xs font-semibold text-brand-text dark:text-brand tracking-wide">
                  Для авторов и разработчиков 14–18 лет · Согласие родителей и защищённый счёт в ₽
                </p>
              </StaggerItem>
              <StaggerItem>
                <h1
                  className="mt-3 font-display font-bold tracking-tight text-neutral-900 dark:text-white leading-[1.08]"
                  style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
                >
                  Реальные фриланс-проекты для молодёжи: дизайн, монтаж, веб и тексты.
                </h1>
              </StaggerItem>
              <StaggerItem>
                <p className="mt-5 text-base sm:text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-2xl">
                  VibeWorking соединяет проверенных заказчиков из России с молодыми специалистами от 14 до 18 лет. Все сделки проходят через поэтапный защищённый счёт в рублях, родительское подтверждение (для 14–17 лет) и безопасные чаты.
                </p>
              </StaggerItem>

              <StaggerItem>
                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <Link
                    to="/jobs"
                    className="btn-sheen inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-hover whitespace-nowrap shrink-0"
                  >
                    <span>Смотреть заказы</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-neutral-300 dark:border-dark-border text-sm font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-dark-surface hover:border-neutral-400 dark:hover:border-neutral-500 whitespace-nowrap shrink-0"
                  >
                    <span>Создать аккаунт</span>
                  </Link>
                </div>
              </StaggerItem>
            </StaggerContainer>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              className="lg:col-span-5"
            >
              <div className="group h-full min-h-[280px] rounded-xl overflow-hidden border border-neutral-200 dark:border-dark-border bg-neutral-100 dark:bg-dark-surface transition-shadow duration-200 hover:shadow-md">
                <img
                  src={heroStudioImg}
                  alt="Молодой дизайнер работает над графическими проектами за рабочим столом"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
              </div>
            </motion.div>
          </div>

          {/* 4-column Proof / Safety Strip */}
          <div className="mt-12 pt-8 border-t border-neutral-200 dark:border-dark-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="rounded-xl p-3 -m-3 transition-colors duration-200 hover:bg-neutral-50/90 dark:hover:bg-dark-surface/60">
              <p className="font-mono text-2xl font-semibold text-neutral-900 dark:text-white tabular-nums">
                14–18 лет
              </p>
              <p className="mt-1 text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Прозрачные возрастные правила
              </p>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Регистрация с 14 лет. Для 14–17 лет нужно согласие родителей по ст. 26 ГК РФ, с 18 лет — сразу полный доступ.
              </p>
            </div>
            <div className="rounded-xl p-3 -m-3 transition-colors duration-200 hover:bg-neutral-50/90 dark:hover:bg-dark-surface/60">
              <p className="font-mono text-2xl font-semibold text-neutral-900 dark:text-white tabular-nums">
                100% ₽
              </p>
              <p className="mt-1 text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Поэтапный защищённый счёт
              </p>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Заказчик резервирует бюджет заранее; выплата переводится исполнителю после приёмки этапа.
              </p>
            </div>
            <div className="rounded-xl p-3 -m-3 transition-colors duration-200 hover:bg-neutral-50/90 dark:hover:bg-dark-surface/60">
              <p className="font-mono text-2xl font-semibold text-neutral-900 dark:text-white tabular-nums">
                7 дней
              </p>
              <p className="mt-1 text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Автоподтверждение оплаты
              </p>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Если заказчик не отвечает 7 дней после сдачи работы, средства автоматически переходят исполнителю.
              </p>
            </div>
            <div className="rounded-xl p-3 -m-3 transition-colors duration-200 hover:bg-neutral-50/90 dark:hover:bg-dark-surface/60">
              <p className="font-mono text-2xl font-semibold text-neutral-900 dark:text-white tabular-nums">
                Подписки
              </p>
              <p className="mt-1 text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Мгновенные оповещения о заказах
              </p>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Подпишитесь на нужные категории и получайте уведомления на сайте и на почту, как только появится новый заказ.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Open Gigs Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-neutral-900 dark:text-white">
              Открытые заказы сейчас
            </h2>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Актуальные задачи по дизайну, видеомонтажу, веб-разработке, учёбе и текстам.
            </p>
          </div>
          <Link
            to="/jobs"
            className="link-sweep inline-flex items-center gap-1.5 text-sm font-semibold text-brand-text dark:text-brand whitespace-nowrap"
          >
            <span>Смотреть все заказы ({jobs.length})</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {featuredJobs.length === 0 ? (
          <div className="card-hover-fx bg-white dark:bg-dark-surface border border-neutral-200 dark:border-dark-border rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                Опубликованных заказов пока нет
              </h3>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Разместите первый заказ на бирже или подпишитесь на нужную категорию, чтобы узнать о новых задачах первыми.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Link
                to="/jobs"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-neutral-300 dark:border-dark-border text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-dark-elevated"
              >
                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Подписаться на категории</span>
              </Link>
              <Link
                to="/jobs/new"
                className="btn-sheen px-4 py-2 rounded-lg bg-brand text-brand-ink text-xs font-semibold hover:bg-brand-hover"
              >
                Разместить заказ
              </Link>
            </div>
          </div>
        ) : (
          <StaggerContainer className="space-y-4" stagger={0.04}>
            {featuredJobs.map((job) => (
              <StaggerItem key={job.id}>
                <JobCard job={job} />
              </StaggerItem>
            ))}
          </StaggerContainer>
        )}
      </section>

      {/* Safety Architecture + Featured Teen Talent */}
      <section className="bg-neutral-50/70 dark:bg-dark-surface/50 border-t border-neutral-200 dark:border-dark-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7 space-y-6">
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-neutral-900 dark:text-white">
                Как устроен безопасный фриланс
              </h2>
              <div className="divide-y divide-neutral-200 dark:divide-dark-border border-t border-b border-neutral-200 dark:border-dark-border">
                <div className="group py-5 flex items-start gap-4 transition-colors">
                  <ShieldCheck
                    className="w-5 h-5 text-brand-text dark:text-brand mt-0.5 shrink-0 transition-transform duration-200 group-hover:scale-110"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                      01. Проверка возраста и согласие родителей
                    </h3>
                    <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      При регистрации указывается дата рождения. Участники 14–17 лет отправляют запрос на подтверждение родителю или законному представителю по ст. 26 ГК РФ, а с 18 лет профиль активируется сразу.
                    </p>
                  </div>
                </div>
                <div className="group py-5 flex items-start gap-4 transition-colors">
                  <Lock
                    className="w-5 h-5 text-brand-text dark:text-brand mt-0.5 shrink-0 transition-transform duration-200 group-hover:scale-110"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                      02. Поэтапный защищённый счёт и арбитраж
                    </h3>
                    <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      Заказчик резервирует оплату на защищённом счёте до старта работ. При возникновении спора команда безопасности изучает переписку и файлы, распределяя выплату по факту выполненной работы.
                    </p>
                  </div>
                </div>
                <div className="group py-5 flex items-start gap-4 transition-colors">
                  <MessageSquareWarning
                    className="w-5 h-5 text-brand-text dark:text-brand mt-0.5 shrink-0 transition-transform duration-200 group-hover:scale-110"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                      03. Защита контактов до найма
                    </h3>
                    <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      Телефоны (+7 / 8...), электронная почта и ссылки на мессенджеры автоматически скрываются в чатах до оформления официальной сделки.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <h2 className="text-xl font-display font-bold text-neutral-900 dark:text-white">
                Активные молодые специалисты
              </h2>
              {featuredCreators.length === 0 ? (
                <div className="card-hover-fx bg-white dark:bg-dark-surface border border-neutral-200 dark:border-dark-border rounded-xl p-6 space-y-3">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                    Станьте одним из первых исполнителей
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    Создайте профиль, добавьте навыки и примеры работ в портфолио — заказчики смогут находить вас напрямую и приглашать на проекты.
                  </p>
                  <Link
                    to="/auth"
                    className="btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand text-brand-ink text-xs font-semibold hover:bg-brand-hover"
                  >
                    <span>Заполнить профиль</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                featuredCreators.map((creator) => (
                  <Link
                    key={creator.uid}
                    to={`/profile/${creator.uid}`}
                    className="card-hover-fx block bg-white dark:bg-dark-surface border border-neutral-200 dark:border-dark-border rounded-xl p-5 hover:border-brand dark:hover:border-brand"
                  >
                    <div className="flex items-start gap-4">
                      <Avatar name={creator.displayName} src={creator.photoURL} size="lg" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-neutral-900 dark:text-white truncate">
                            {creator.displayName}
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-mono font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            {creator.rating.toFixed(1)}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {AGE_GROUP_LABELS[creator.ageGroupLabel]} · Выполнено заказов: {creator.completedJobs}
                        </p>
                        {creator.bio && (
                          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 line-clamp-2">
                            {creator.bio}
                          </p>
                        )}
                        {creator.skills.length > 0 && (
                          <p className="mt-2 text-xs text-brand-text dark:text-brand font-medium">
                            {creator.skills.slice(0, 4).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
