import React from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';

export default function AddTabPlaceholder() {
  return <Redirect href="/expense/add" />;
}

