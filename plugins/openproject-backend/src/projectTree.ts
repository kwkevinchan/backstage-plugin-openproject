/*
 * Copyright 2026 The backstage-plugin-openproject Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  type Entity,
  RELATION_HAS_PART,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  isOpenProjectResource,
  readOpenProjectEntityRef,
  RELATION_TRACKED_IN,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/** A catalog entity or an OpenProject project in the tree of an entity. */
export interface TreeNode {
  /** Unique in the tree. */
  id: string;
  title: string;
  /** Missing for a project that is not in the catalog. */
  entityRef?: string;
  /** Identifier of the project. Missing for an entity. */
  project?: string;
  children: TreeNode[];
}

export interface TreeOptions {
  annotationPrefix: string;
  instanceName: string;
  /** The relations that lead from an entity to others. */
  relations: string[];
  /** How many of these relations to follow in a row. */
  maxDepth: number;
  /** Reads entities as the caller. */
  readEntities: (refs: string[]) => Promise<(Entity | undefined)[]>;
}

const targetsOf = (entity: Entity, relations: string[]): string[] =>
  (entity.relations ?? [])
    .filter(({ type }) => relations.includes(type))
    .map(({ targetRef }) => targetRef);

const toEntityNode = (entity: Entity): TreeNode => ({
  id: stringifyEntityRef(entity),
  title: entity.metadata.title ?? entity.metadata.name,
  entityRef: stringifyEntityRef(entity),
  children: [],
});

/** A project whose entity has a relation to another entity. */
interface RelatedProject {
  identifier: string;
  /** The closest entity with the relation. */
  finder: TreeNode;
}

class TreeBuilder {
  /** Everything that was asked for, so that relations in a circle end. */
  private readonly seen = new Set<string>();
  /** The entities of the projects that were found, by identifier. */
  private readonly resources = new Map<string, Entity>();
  /** The same the other way round, by reference. */
  private readonly identifiers = new Map<string, string[]>();
  /** The projects in the tree, by identifier. */
  private readonly placed = new Map<string, TreeNode>();

  constructor(private readonly options: TreeOptions) {}

  async build(root: Entity): Promise<TreeNode> {
    this.seen.add(stringifyEntityRef(root));
    const rootNode = toEntityNode(root);
    let related: RelatedProject[] = [];
    if (isOpenProjectResource(root)) {
      this.keepResource(root);
      this.identifiersOf(root).forEach(item => this.place(rootNode, item));
    } else {
      related = await this.walkEntities(root, rootNode);
    }
    await this.readSubprojects();

    this.placeSubprojects([...this.placed.keys()]);
    this.placeRelated(related);
    for (const [identifier, node] of this.placed) {
      const entity = this.resources.get(identifier);
      if (entity) node.entityRef = stringifyEntityRef(entity);
    }
    this.prune(rootNode);
    // The page of a project starts with the project and not with its entity.
    return isOpenProjectResource(root)
      ? rootNode.children[0] ?? rootNode
      : rootNode;
  }

  /**
   * Goes from entity to entity and places the projects that they name.
   * Returns the projects that it met as entities of their own.
   */
  private async walkEntities(
    root: Entity,
    rootNode: TreeNode,
  ): Promise<RelatedProject[]> {
    const { relations, maxDepth } = this.options;
    const related: RelatedProject[] = [];
    let level = [{ entity: root, node: rootNode }];
    for (let depth = 0; level.length > 0; depth++) {
      for (const { entity, node } of level) {
        this.identifiersOf(entity).forEach(item => this.place(node, item));
      }
      const named = await this.readNew(
        level.flatMap(({ entity }) => targetsOf(entity, [RELATION_TRACKED_IN])),
      );
      named.filter(isOpenProjectResource).forEach(item => {
        this.keepResource(item);
      });
      if (depth === maxDepth) break;

      const finders = new Map<string, TreeNode>();
      for (const { entity, node } of level) {
        for (const ref of targetsOf(entity, relations)) {
          if (!finders.has(ref)) finders.set(ref, node);
        }
      }
      const found = await this.readNew([...finders.keys()]);
      level = [];
      for (const entity of found) {
        const finder = finders.get(stringifyEntityRef(entity)) ?? rootNode;
        if (isOpenProjectResource(entity)) {
          for (const identifier of this.keepResource(entity)) {
            related.push({ identifier, finder });
          }
        } else {
          const node = toEntityNode(entity);
          finder.children.push(node);
          level.push({ entity, node });
        }
      }
    }
    return related;
  }

  /** Reads the entities of all subprojects of the projects found so far. */
  private async readSubprojects(): Promise<void> {
    let level = [...this.resources.values()];
    while (level.length > 0) {
      level = (
        await this.readNew(
          level.flatMap(item => targetsOf(item, [RELATION_HAS_PART])),
        )
      ).filter(isOpenProjectResource);
      level.forEach(item => this.keepResource(item));
    }
  }

  /** Places what is below some projects of the tree and not in it yet. */
  private placeSubprojects(identifiers: string[]): void {
    const queue = [...identifiers];
    for (const identifier of queue) {
      const parent = this.placed.get(identifier);
      if (!parent) continue;
      for (const child of this.subprojectsOf(identifier)) {
        if (this.place(parent, child)) queue.push(child);
      }
    }
  }

  private placeRelated(related: RelatedProject[]): void {
    const open = related.filter(({ identifier }) => {
      return !this.placed.has(identifier);
    });
    const below = new Map(
      open.map(({ identifier }) => [identifier, this.allBelow(identifier)]),
    );
    // One that is below another of them comes with that one.
    const isBelowOther = (identifier: string) =>
      open.some(
        other =>
          below.get(other.identifier)!.has(identifier) &&
          !below.get(identifier)!.has(other.identifier),
      );
    const tops = open.filter(({ identifier }) => !isBelowOther(identifier));
    tops.forEach(({ identifier, finder }) => this.place(finder, identifier));
    this.placeSubprojects(tops.map(({ identifier }) => identifier));
  }

  /** Adds a project to the tree unless it is there already. */
  private place(parent: TreeNode, identifier: string): boolean {
    if (this.placed.has(identifier)) return false;
    const node: TreeNode = {
      id: `project:${identifier}`,
      title: identifier,
      project: identifier,
      children: [],
    };
    this.placed.set(identifier, node);
    parent.children.push(node);
    return true;
  }

  /** Removes the entities that lead to no project. */
  private prune(node: TreeNode): boolean {
    node.children = node.children.filter(child => this.prune(child));
    return node.project !== undefined || node.children.length > 0;
  }

  private subprojectsOf(identifier: string): string[] {
    const entity = this.resources.get(identifier);
    if (!entity) return [];
    return targetsOf(entity, [RELATION_HAS_PART]).flatMap(
      ref => this.identifiers.get(ref) ?? [],
    );
  }

  private allBelow(identifier: string): Set<string> {
    const found = new Set<string>();
    const queue = [identifier];
    for (const item of queue) {
      for (const child of this.subprojectsOf(item)) {
        if (found.has(child)) continue;
        found.add(child);
        queue.push(child);
      }
    }
    return found;
  }

  private identifiersOf(entity: Entity): string[] {
    const { annotationPrefix, instanceName } = this.options;
    try {
      const ref = readOpenProjectEntityRef(entity, annotationPrefix);
      const isHere = (ref?.instance ?? instanceName) === instanceName;
      return ref && isHere ? ref.projects : [];
    } catch {
      // Wrong annotations; the page of that entity tells what is wrong.
      return [];
    }
  }

  private keepResource(entity: Entity): string[] {
    const identifiers = this.identifiersOf(entity);
    identifiers.forEach(item => this.resources.set(item, entity));
    this.identifiers.set(stringifyEntityRef(entity), identifiers);
    return identifiers;
  }

  private async readNew(refs: string[]): Promise<Entity[]> {
    const fresh = [...new Set(refs)].filter(ref => !this.seen.has(ref));
    if (fresh.length === 0) return [];
    fresh.forEach(ref => this.seen.add(ref));
    return (await this.options.readEntities(fresh)).filter(
      (item): item is Entity => item !== undefined,
    );
  }
}

/**
 * Finds the projects of an entity, of the entities it leads to, and the
 * subprojects of all of them. Reads only the catalog. Every entity and every
 * project is in the tree once, however many ways lead to it.
 *
 * A project belongs, in this order, to
 *
 * 1. the closest entity that names it in its annotation,
 * 2. the project above it,
 * 3. the closest entity with a relation to it, for example its owner.
 */
export function buildProjectTree(
  root: Entity,
  options: TreeOptions,
): Promise<TreeNode> {
  return new TreeBuilder(options).build(root);
}

/** The node with an id, below another one or that one itself. */
export function findNode(tree: TreeNode, id: string): TreeNode | undefined {
  if (tree.id === id) return tree;
  for (const child of tree.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

/** The identifiers of all projects of a node and below. */
export function projectsOf(node: TreeNode): string[] {
  return [
    ...(node.project === undefined ? [] : [node.project]),
    ...node.children.flatMap(projectsOf),
  ];
}
