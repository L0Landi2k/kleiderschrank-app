import type { LookId, QuizSet } from '@/domain/styleQuiz';

/** Bilder des Stil-Quiz (KI-erzeugt, markenfrei, 9:16; keine Produkte eines Shops). */
const IMAGES: Record<QuizSet, Partial<Record<LookId, number>>> = {
  women: {
    klassisch: require('../../../assets/quiz/women-klassisch.webp'),
    streetwear: require('../../../assets/quiz/women-streetwear.webp'),
    minimalistisch: require('../../../assets/quiz/women-minimalistisch.webp'),
    romantisch: require('../../../assets/quiz/women-romantisch.webp'),
    lässig: require('../../../assets/quiz/women-laessig.webp'),
    elegant: require('../../../assets/quiz/women-elegant.webp'),
    sportlich: require('../../../assets/quiz/women-sportlich.webp'),
    business: require('../../../assets/quiz/women-business.webp'),
    boho: require('../../../assets/quiz/women-boho.webp'),
    edgy: require('../../../assets/quiz/women-edgy.webp'),
    preppy: require('../../../assets/quiz/women-preppy.webp'),
    vintage: require('../../../assets/quiz/women-vintage.webp'),
    warm: require('../../../assets/quiz/women-warm.webp'),
    cool: require('../../../assets/quiz/women-cool.webp'),
    mono: require('../../../assets/quiz/women-mono.webp'),
    bunt: require('../../../assets/quiz/women-bunt.webp'),
  },
  men: {
    klassisch: require('../../../assets/quiz/men-klassisch.webp'),
    streetwear: require('../../../assets/quiz/men-streetwear.webp'),
    minimalistisch: require('../../../assets/quiz/men-minimalistisch.webp'),
    vintage: require('../../../assets/quiz/men-vintage.webp'),
    lässig: require('../../../assets/quiz/men-laessig.webp'),
    elegant: require('../../../assets/quiz/men-elegant.webp'),
    sportlich: require('../../../assets/quiz/men-sportlich.webp'),
    business: require('../../../assets/quiz/men-business.webp'),
    boho: require('../../../assets/quiz/men-boho.webp'),
    edgy: require('../../../assets/quiz/men-edgy.webp'),
    preppy: require('../../../assets/quiz/men-preppy.webp'),
    robust: require('../../../assets/quiz/men-robust.webp'),
    warm: require('../../../assets/quiz/men-warm.webp'),
    cool: require('../../../assets/quiz/men-cool.webp'),
    mono: require('../../../assets/quiz/men-mono.webp'),
    bunt: require('../../../assets/quiz/men-bunt.webp'),
  },
};

export const QUIZ_IMAGE_ASPECT = 9 / 16;

export const quizImage = (set: QuizSet, id: LookId): number | undefined => IMAGES[set][id];
