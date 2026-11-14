import { mathematicsLab } from './labs/features/mathematics/MathematicsLab';
import { physicsLab } from './labs/features/physics/PhysicsLab';
import { LabCatalogHost } from './labs/ui/experiment/LabCatalogHost';

export function MathLabWorkspace() {
  return <LabCatalogHost manifest={mathematicsLab} />;
}

export function PhysicsLabWorkspace() {
  return <LabCatalogHost manifest={physicsLab} />;
}
