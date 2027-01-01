"use client";

/**
 * Los productos de una sección de la carta, que se ordenan arrastrando (pedido de Jahnn, 1-ene-2027), de manera sutil:
 * la carta se ve igual. Con el mouse se arrastra desde cualquier parte de la línea (el asa ⋮⋮ solo aparece al pasar);
 * en el celular, manteniendo el dedo un momento (deslizar sigue bajando la página); con teclado, Tab hasta el asa,
 * espacio y flechas. Un clic normal no arrastra: abre la ficha. Cada sección es su propio grupo: no se cruzan.
 */

import type { CSSProperties, ReactNode } from "react";
import {
  DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type Announcements, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { reorderColumn } from "@/lib/dnd-reorder";

type Item = { ref: string; nombre: string };

export function SeccionOrdenable({ items, onMover, children }: {
  items: Item[];
  /** La sección completa ya reordenada, y el producto que se movió. */
  onMover: (refs: string[], movido: Item) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((i) => i.ref);
  const nombre = (id: string | number) => items.find((i) => i.ref === id)?.nombre ?? "El producto";
  const lugar = (id: string | number) => `${ids.indexOf(String(id)) + 1} de ${ids.length}`;
  const avisos: Announcements = {
    onDragStart: ({ active }) => `${nombre(active.id)}: agarrado, lugar ${lugar(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${nombre(active.id)}: lugar ${lugar(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${nombre(active.id)}: queda en el lugar ${lugar(over.id)}.` : `${nombre(active.id)}: sin cambios.`),
    onDragCancel: ({ active }) => `${nombre(active.id)}: vuelve a su lugar.`,
  };
  const alSoltar = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const movido = items.find((i) => i.ref === active.id);
    if (movido) onMover(reorderColumn(ids, movido.ref, String(over.id)), movido);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={alSoltar}
      modifiers={[({ transform }) => ({ ...transform, x: 0 })]}
      accessibility={{ announcements: avisos, screenReaderInstructions: { draggable: "Espacio para agarrar, flechas para mover, espacio para soltar, Escape para cancelar." } }}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="space-y-2">{children}</ul>
      </SortableContext>
    </DndContext>
  );
}

/** Una línea de la carta que se puede mover. El asa va en el margen: no ocupa lugar ni mueve el texto. */
export function LineaOrdenable({ item, children }: { item: Item; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.ref, attributes: { roleDescription: "producto que se puede mover" },
  });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    WebkitTouchCallout: "none",
    ...(isDragging ? { position: "relative", zIndex: 10 } : null),
  };
  return (
    // El teclado solo arrastra desde el asa (activador): Enter en el producto sigue abriendo su ficha.
    <li ref={setNodeRef} style={style} {...listeners}
      className={`group/linea relative select-none ${isDragging ? "[&_button]:cursor-grabbing [&>button:last-child]:bg-white [&>button:last-child]:shadow-md" : ""}`}>
      <button type="button" ref={setActivatorNodeRef} {...attributes} aria-label={`Mover ${item.nombre}`}
        className={`absolute -left-6 top-1.5 rounded p-0.5 text-gray-300 transition-opacity cursor-grab focus-visible:opacity-100 group-hover/linea:opacity-100 ${isDragging ? "opacity-100" : "opacity-0"}`}>
        <GripVertical className="w-3.5 h-3.5" aria-hidden />
      </button>
      {children}
    </li>
  );
}
