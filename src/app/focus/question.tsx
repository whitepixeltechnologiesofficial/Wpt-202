// S-16 Focus question
import React from 'react';
import { answerFocus } from '../../services';
import { t } from '../../text';
import { Question } from '../../ui/shell/Question';

export default function FocusQuestionScreen() {
  return <Question mode="day" title={t('focus.questionTitle')} body={t('focus.questionBody')} note={t('focus.questionNote')} onAnswer={answerFocus} />;
}
