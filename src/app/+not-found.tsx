/** An old or wrong link opens Home instead of an error page. */
import { Redirect } from 'expo-router';
import React from 'react';

export default function NotFound() {
  return <Redirect href="/" />;
}
