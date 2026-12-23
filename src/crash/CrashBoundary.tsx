import { Component, type ErrorInfo, type ReactNode } from 'react';
import { CrashScreen } from './CrashScreen';
import { recordCrash } from './crashLog';

/** Without one, React answers an error in a render by removing the whole page. */
export class CrashBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    recordCrash('render', error, info.componentStack ?? '');
  }

  render() {
    return this.state.crashed ? <CrashScreen /> : this.props.children;
  }
}
