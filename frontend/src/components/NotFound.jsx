import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from './ui';

export default function NotFound() {
  return (
    <EmptyState icon={Compass} title="Page not found" action={<Link className="btn btn-primary" to="/dashboard">Go to Dashboard</Link>}>
      This address doesn't match any page in Vault Manager.
    </EmptyState>
  );
}
