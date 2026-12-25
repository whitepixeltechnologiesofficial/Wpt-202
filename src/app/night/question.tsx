// S-42 Morning question
import React from 'react';
import { answerNight } from '../../services';
import { t } from '../../text';
import { Question } from '../../ui/shell/Question';

export default function MorningQuestionScreen() {
  return <Question mode="night" title={t('morningQuestion.title')} body={t('morningQuestion.body')} note={t('morningQuestion.note')} onAnswer={answerNight} />;
}
