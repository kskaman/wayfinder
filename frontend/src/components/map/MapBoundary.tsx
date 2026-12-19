import { Component, type ReactNode } from 'react';
import { MapMessage } from './MapMessage';

/** Keeps a problem in the map inside the map. Without it, React would remove the whole page. */
export class MapBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError = () => ({ hasFailed: true });

  render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <MapMessage title="The map stopped working">
        Your trip goes on without it. Reload the page to bring the map back.
      </MapMessage>
    );
  }
}
