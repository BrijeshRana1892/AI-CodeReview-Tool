import { Component } from 'react';
import ErrorState from './ErrorState';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error ? (
      <ErrorState error={this.state.error} title="This page crashed" />
    ) : (
      this.props.children
    );
  }
}
