import React, { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { 
  DndContext, 
  DragOverlay, 
  pointerWithin,
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors,
  useDraggable,
  useDroppable
} from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import api, { getApiError } from '../../lib/api'
import { HelpCircle, PlusCircle, Trash, Edit, Users, X, Move, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import TutorialModal from '../../components/TutorialModal'
import { useTutorial } from '../../components/useTutorial'
import seatingChartTutorial from '../../assets/tutorials/seating-chart.json'

const ROOM_WIDTH = 2000
const ROOM_HEIGHT = 1500

const SeatingChartPage = () => {
  const queryClient = useQueryClient()
  const toast = useToast()
  const tutorial = useTutorial(seatingChartTutorial)
  const [showTableForm, setShowTableForm] = useState(false)
  const [editingTable, setEditingTable] = useState(null)
  const [dragged, setDragged] = useState(null) // drag data of the person or table being moved
  const [picked, setPicked] = useState(null) // person chosen by tap, waiting for a seat
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [panStart, setPanStart] = useState({ x: 0, y: 0 })
  const roomRef = useRef(null)
  const [formData, setFormData] = useState({
    name: '',
    capacity: 8,
    shape: 'round',
    position_x: 100,
    position_y: 100,
    notes: ''
  })

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6, // Small threshold to avoid accidental drags on click
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: undefined,
    })
  )

  const { data: tables, isLoading: tablesLoading } = useQuery({
    queryKey: ['seating-tables'],
    queryFn: () => api.get('/seating/tables?include_assignments=true').then(res => res.data),
  })

  // Everyone who still needs a seat, person by person (plus-ones included).
  const { data: unassignedGuests, isError: unassignedGuestsErrored } = useQuery({
    queryKey: ['unassigned-guests'],
    queryFn: () => api.get('/seating/guests/unassigned').then(res => res.data),
    retry: false,
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['seating-tables'] })
    queryClient.invalidateQueries({ queryKey: ['unassigned-guests'] })
  }
  const onError = (error) => toast.error(getApiError(error, 'That did not work. Please try again.'))

  const saveTable = useMutation({
    mutationFn: ({ id, data }) => (id ? api.put(`/seating/tables/${id}`, data) : api.post('/seating/tables', data)),
    onSuccess: () => {
      refresh()
      resetForm()
      setShowTableForm(false)
    },
    onError,
  })

  const deleteTable = useMutation({
    mutationFn: (id) => api.delete(`/seating/tables/${id}`),
    onSuccess: refresh,
    onError,
  })

  // The server frees the person's old seat and whoever sat here before, in one step.
  const assignGuest = useMutation({
    mutationFn: ({ table_id, ...data }) => api.post(`/seating/tables/${table_id}/assign`, data),
    onSuccess: refresh,
    onError,
  })

  const unassignGuest = useMutation({
    mutationFn: (id) => api.delete(`/seating/assignments/${id}`),
    onSuccess: refresh,
    onError,
  })

  const seatPerson = (person, tableId, seatNumber) =>
    assignGuest.mutate({
      table_id: tableId,
      seat_number: seatNumber,
      guest_id: person.guestId,
      attendee_name: person.attendeeName || null,
    })

  const resetForm = () => {
    setFormData({
      name: '',
      capacity: 8,
      shape: 'round',
      position_x: 100,
      position_y: 100,
      notes: ''
    })
    setEditingTable(null)
  }

  const handleEditTable = (table) => {
    setEditingTable(table.id)
    setFormData({
      name: table.name,
      capacity: table.capacity,
      shape: table.shape,
      position_x: table.position_x,
      position_y: table.position_y,
      notes: table.notes || ''
    })
    setShowTableForm(true)
  }

  const handleSubmitTable = (e) => {
    e.preventDefault()
    if (editingTable) return saveTable.mutate({ id: editingTable, data: formData })
    // New tables go to the next free place in a grid, so they never cover each other.
    const taken = tables || []
    let slot = 0
    const spot = (n) => ({ position_x: 100 + (n % 4) * 460, position_y: 100 + Math.floor(n / 4) * 460 })
    while (
      slot < 40 &&
      taken.some((o) => Math.abs(o.position_x - spot(slot).position_x) < 400 && Math.abs(o.position_y - spot(slot).position_y) < 400)
    ) slot += 1
    saveTable.mutate({ data: { ...formData, ...spot(slot) } })
  }

  const handleDragEnd = ({ active, over, delta }) => {
    const from = active.data.current
    const to = over?.data.current
    setDragged(null)
    setPicked(null)

    if (from?.type === 'table') {
      const table = tables?.find((o) => o.id === from.tableId)
      if (!table) return
      const clamp = (v, max) => Math.round(Math.max(0, Math.min(max, v)))
      saveTable.mutate({
        id: table.id,
        data: {
          name: table.name, capacity: table.capacity, shape: table.shape,
          position_x: clamp(table.position_x + delta.x / zoom, ROOM_WIDTH - 200),
          position_y: clamp(table.position_y + delta.y / zoom, ROOM_HEIGHT - 200),
        },
      })
      return
    }
    if (!from?.guestId) return
    if (to?.type === 'seat') {
      if (from.type === 'seat' && from.tableId === to.tableId && from.seatNumber === to.seatNumber) return
      seatPerson(from, to.tableId, to.seatNumber)
    } else if (from.type === 'seat' && to?.type === 'unassigned') {
      unassignGuest.mutate(from.assignmentId)
    }
  }

  // Pan handlers
  const handleMouseDown = (e) => {
    if (e.button === 1 || (e.button === 0 && e.ctrlKey)) { // Middle mouse or Ctrl+Left
      setIsPanning(true)
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
      e.preventDefault()
    }
  }

  const handleMouseMove = (e) => {
    if (isPanning) {
      setPan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y
      })
    }
  }

  const handleMouseUp = () => {
    setIsPanning(false)
  }

  const csvField = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`

  // Generated client-side from the already-loaded table/assignment data —
  // there is no GET /seating/export.csv route on the backend.
  const handleExportCsv = () => {
    const rows = [['Table', 'Seat', 'Guest']]
    for (const table of tables || []) {
      for (const a of table.assignments || []) {
        const name = a.display_name || 'Guest'
        rows.push([table.name, a.seat_number ?? '', name])
      }
    }
    const csv = rows.map((row) => row.map(csvField).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'seating-plan.csv'
    link.click()
    window.URL.revokeObjectURL(url)
  }

  useEffect(() => {
    const room = roomRef.current
    if (room) {
      room.addEventListener('mousedown', handleMouseDown)
      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
      return () => {
        room.removeEventListener('mousedown', handleMouseDown)
        window.removeEventListener('mousemove', handleMouseMove)
        window.removeEventListener('mouseup', handleMouseUp)
      }
    }
  }, [isPanning, panStart, pan])

  if (tablesLoading) {
    return <div className="p-6">Loading seating chart...</div>
  }

  return (
    <div className="p-6">
      <TutorialModal
        isOpen={tutorial.isOpen}
        onClose={tutorial.close}
        tutorial={seatingChartTutorial}
      />
      <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Seating Chart</h1>
          <p className="text-gray-700 mt-1">Drag a person onto a seat, or tap the person and then the seat</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={tutorial.open}
            aria-label="Show seating chart tutorial"
            className="flex items-center gap-2 bg-white text-gray-700 border border-gray-300 px-3 py-2 rounded-lg hover:bg-gray-50 font-medium"
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
            Help
          </button>
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-2 bg-gray-800 text-white px-3 py-2 rounded-lg hover:bg-black font-medium"
          >
            Export CSV
          </button>
          <button
            onClick={() => setZoom(Math.min(2, zoom + 0.1))}
            className="flex items-center gap-2 bg-gray-200 text-gray-900 p-2 rounded-lg hover:bg-gray-300 font-medium"
            aria-label="Zoom in"
            title="Zoom in"
          >
            <ZoomIn className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            onClick={() => setZoom(Math.max(0.5, zoom - 0.1))}
            className="flex items-center gap-2 bg-gray-200 text-gray-900 p-2 rounded-lg hover:bg-gray-300 font-medium"
            aria-label="Zoom out"
            title="Zoom out"
          >
            <ZoomOut className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            onClick={() => {
              setZoom(1)
              setPan({ x: 0, y: 0 })
            }}
            className="flex items-center gap-2 bg-gray-200 text-gray-900 px-3 py-2 rounded-lg hover:bg-gray-300 font-medium"
            aria-label="Reset zoom and recentre the canvas"
            title="Reset zoom"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reset zoom
          </button>
          <button
            onClick={() => {
              resetForm()
              setShowTableForm(true)
            }}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
          >
            <PlusCircle className="w-5 h-5" />
            Add Table
          </button>
        </div>
      </div>

      {/* Table Form Modal */}
      {showTableForm && (
        <div className="fixed inset-0 bg-gray-200 bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-gray-900">
                  {editingTable ? 'Edit Table' : 'Add New Table'}
                </h2>
                <button
                  onClick={() => {
                    resetForm()
                    setShowTableForm(false)
                  }}
                  className="text-gray-500 hover:text-gray-700"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              <form onSubmit={handleSubmitTable} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1 text-gray-700">Table Name *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1 text-gray-700">Capacity *</label>
                    <input
                      type="number"
                      min="1"
                      value={formData.capacity}
                      onChange={(e) => setFormData({ ...formData, capacity: parseInt(e.target.value) || 1 })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1 text-gray-700">Shape</label>
                    <select
                      value={formData.shape}
                      onChange={(e) => setFormData({ ...formData, shape: e.target.value })}
                      aria-describedby="seat-shape-help"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                    >
                      <option value="round" title="Best for intimate conversation; seats arranged evenly around the edge.">Round — intimate, conversational</option>
                      <option value="rectangular" title="Long banquet style; great for large families or head tables.">Rectangular — banquet / head table</option>
                      <option value="square" title="Compact and modern; equal sides, fits 4–8 guests.">Square — compact, modern</option>
                    </select>
                    <p id="seat-shape-help" className="text-xs text-gray-500 mt-1">
                      Round seats are placed around the edge; rectangular and square tables seat guests along all sides.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetForm()
                      setShowTableForm(false)
                    }}
                    className="px-4 py-2 border-2 border-gray-400 text-gray-900 rounded-lg hover:bg-gray-100 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    {editingTable ? 'Update' : 'Create'} Table
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <DndContext
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragStart={({ active }) => setDragged(active.data.current)}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setDragged(null)}
          >
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Unassigned Guests Sidebar */}
        <UnassignedGuestsDropZone
          guests={unassignedGuests}
          errored={unassignedGuestsErrored}
          picked={picked}
          onPick={(person) => setPicked((p) => (p?.memberId === person.memberId ? null : person))}
        />

        {/* Seating Chart Canvas */}
        <div className="lg:col-span-3">
            <div 
              ref={roomRef}
              className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-lg border-2 border-gray-300 overflow-hidden relative"
              style={{
                width: '100%',
                height: 'calc(100vh - 200px)',
                cursor: isPanning ? 'grabbing' : 'default'
              }}
            >
              <div
                className="relative"
                style={{
                  width: `${ROOM_WIDTH}px`,
                  height: `${ROOM_HEIGHT}px`,
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
              >
                {tables?.map((table) => (
                  <DraggableTable
                    key={table.id}
                    table={table}
                    onEdit={handleEditTable}
                    onDelete={deleteTable.mutate}
                    picked={picked}
                    onSeat={(seatNumber) => {
                      seatPerson(picked, table.id, seatNumber)
                      setPicked(null)
                    }}
                  />
                ))}
                {(!tables || tables.length === 0) && (
                  <div className="absolute inset-0 flex items-center justify-center text-gray-500">
                    <div className="text-center">
                      <p className="text-lg mb-2">No tables yet</p>
                      <p className="text-sm">Choose “Add Table” to create your seating chart</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <DragOverlay>
              {dragged?.guestId && (
                <div className="rounded-lg border-2 border-green-600 bg-green-100 p-2 text-sm font-medium text-gray-900 shadow-lg">
                  {dragged.displayName}
                </div>
              )}
            </DragOverlay>
        </div>
      </div>
      </DndContext>
    </div>
  )
}

// Guest Card Component (Draggable)
function GuestCard({ guest, picked, onPick }) {
  const person = {
    type: 'guest',
    guestId: guest.guest_id,
    attendeeName: guest.attendee_name,
    displayName: guest.display_name,
    memberId: guest.id,
  }
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `person-${guest.id}`, data: person })

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onPick(person)}
      aria-pressed={picked}
      className={`cursor-grab touch-none select-none rounded-lg border-2 p-3 transition-colors active:cursor-grabbing ${
        picked ? 'border-green-700 bg-green-100' : 'border-blue-300 bg-blue-50 hover:bg-blue-100'
      } ${isDragging ? 'opacity-50' : ''}`}
    >
      <p className="text-sm font-medium text-gray-900">{guest.display_name}</p>
      <p className="text-xs text-gray-600">
        {guest.rsvp_status === 'confirmed' ? 'Coming' : 'No answer yet'}
        {guest.dietary ? ` · ${guest.dietary}` : ''}
      </p>
    </div>
  )
}

// Draggable Table Component
function DraggableTable({ table, onEdit, onDelete, picked, onSeat }) {
  const assignments = table.assignments || []
  const occupiedSeats = assignments.filter(a => a.guest_id).length
  
  // Create seat assignments for ALL capacity, not just existing assignments
  // This ensures empty seats are also droppable
  // IMPORTANT: Backend should return all assignments, but if some are missing, create placeholders
  const allSeats = []
  for (let seatNum = 1; seatNum <= table.capacity; seatNum++) {
    const existingAssignment = assignments.find(a => a.seat_number === seatNum)
    if (existingAssignment) {
      allSeats.push(existingAssignment)
    } else {
      // Create a placeholder assignment for empty seats that don't have backend records yet
      allSeats.push({
        id: `temp-${table.id}-${seatNum}`,
        seat_number: seatNum,
        guest_id: null,
        guest: null,
        table_id: table.id
      })
    }
  }
  
  const { attributes, listeners, setNodeRef, transform, isDragging: isTableDragging } = useDraggable({
    id: `table-${table.id}`,
    data: {
      type: 'table',
      tableId: table.id,
      table: table
    },
    disabled: false // Always allow table dragging via handle
  })

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isTableDragging ? 0.7 : 1,
  }

  // Calculate table dimensions based on shape
  const getTableDimensions = () => {
    if (table.shape === 'round') {
      return {
        width: '250px',
        height: '250px',
        borderRadius: '50%'
      }
    } else if (table.shape === 'rectangular') {
      return {
        width: '300px',
        height: '225px',
        borderRadius: '8px'
      }
    } else if (table.shape === 'square') {
      return {
        width: '250px',
        height: '250px',
        borderRadius: '8px'
      }
    }
    return {
      width: '250px',
      height: '250px',
      borderRadius: '8px'
    }
  }

  const tableDimensions = getTableDimensions()
  
  // Calculate seat positions around the table perimeter
  const calculateSeatPositions = () => {
    const seatSize = 60 // Size of each seat
    const seatOffset = 10 // Distance from table edge
    const positions = []
    const capacity = table.capacity
    
    if (table.shape === 'round') {
      // Circular arrangement
      const radius = parseInt(tableDimensions.width) / 2 + seatSize / 2 + seatOffset
      const centerX = parseInt(tableDimensions.width) / 2
      const centerY = parseInt(tableDimensions.height) / 2
      
      for (let i = 0; i < capacity; i++) {
        const angle = (2 * Math.PI * i) / capacity - Math.PI / 2 // Start from top
        const x = centerX + radius * Math.cos(angle) - seatSize / 2
        const y = centerY + radius * Math.sin(angle) - seatSize / 2
        positions.push({ x, y })
      }
    } else if (table.shape === 'rectangular') {
      // Rectangular arrangement - seats around perimeter
      const tableWidth = parseInt(tableDimensions.width)
      const tableHeight = parseInt(tableDimensions.height)
      const perimeter = 2 * (tableWidth + tableHeight)
      const seatSpacing = perimeter / capacity
      let currentDistance = 0
      
      for (let i = 0; i < capacity; i++) {
        let x, y
        
        // Top edge
        if (currentDistance < tableWidth) {
          x = currentDistance - seatSize / 2
          y = -seatSize - seatOffset
        }
        // Right edge
        else if (currentDistance < tableWidth + tableHeight) {
          x = tableWidth + seatOffset
          y = (currentDistance - tableWidth) - seatSize / 2
        }
        // Bottom edge
        else if (currentDistance < 2 * tableWidth + tableHeight) {
          x = tableWidth - (currentDistance - tableWidth - tableHeight) - seatSize / 2
          y = tableHeight + seatOffset
        }
        // Left edge
        else {
          x = -seatSize - seatOffset
          y = tableHeight - (currentDistance - 2 * tableWidth - tableHeight) - seatSize / 2
        }
        
        positions.push({ x, y })
        currentDistance += seatSpacing
      }
    } else {
      // Square arrangement - similar to rectangular but equal sides
      const tableSize = parseInt(tableDimensions.width)
      const perimeter = 4 * tableSize
      const seatSpacing = perimeter / capacity
      let currentDistance = 0
      
      for (let i = 0; i < capacity; i++) {
        let x, y
        
        // Top edge
        if (currentDistance < tableSize) {
          x = currentDistance - seatSize / 2
          y = -seatSize - seatOffset
        }
        // Right edge
        else if (currentDistance < 2 * tableSize) {
          x = tableSize + seatOffset
          y = (currentDistance - tableSize) - seatSize / 2
        }
        // Bottom edge
        else if (currentDistance < 3 * tableSize) {
          x = tableSize - (currentDistance - 2 * tableSize) - seatSize / 2
          y = tableSize + seatOffset
        }
        // Left edge
        else {
          x = -seatSize - seatOffset
          y = tableSize - (currentDistance - 3 * tableSize) - seatSize / 2
        }
        
        positions.push({ x, y })
        currentDistance += seatSpacing
      }
    }
    
    return positions
  }

  const seatPositions = calculateSeatPositions()

  return (
    <div
      style={{
        position: 'absolute',
        left: `${table.position_x}px`,
        top: `${table.position_y}px`,
        zIndex: 1,
      }}
    >
      {/* Table Container */}
      <div
        ref={setNodeRef}
        style={{
          ...style,
          width: tableDimensions.width,
          height: tableDimensions.height,
          borderRadius: tableDimensions.borderRadius,
          position: 'relative',
        }}
        className={`bg-white border-2 border-gray-300 p-4 shadow-lg transition-all ${
          isTableDragging ? 'cursor-grabbing' : ''
        }`}
        onMouseDown={(e) => {
          // Only allow table dragging via handle
          if (!e.target.closest('.drag-handle')) {
            e.stopPropagation()
          }
        }}
      >
        {/* Centered label + toolbar (so it fits round tables and doesn't overlap seats) */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-10">
          {/* Toolbar */}
          <div className="flex items-center gap-2 mb-2 pointer-events-auto">
            <button
              {...listeners}
              {...attributes}
              className="drag-handle p-2 text-gray-500 hover:bg-gray-100 rounded cursor-move"
              title="Drag to reposition table"
              aria-label={`Drag to reposition ${table.name}`}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <Move className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                onEdit(table)
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="p-2 text-blue-600 hover:bg-blue-50 rounded"
              aria-label={`Edit table ${table.name}`}
              title="Edit table"
            >
              <Edit className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                if (window.confirm(`Delete ${table.name}?`)) {
                  onDelete(table.id)
                }
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="p-2 text-red-600 hover:bg-red-50 rounded"
              aria-label={`Delete table ${table.name}`}
              title="Delete table"
            >
              <Trash className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <h4 className="font-semibold text-gray-900 leading-tight max-w-full truncate">
            {table.name}
          </h4>
          <p className="text-xs text-gray-600 mt-1">
            {occupiedSeats} / {table.capacity} seats
          </p>
        </div>
      </div>
      
      {/* Seats positioned around table */}
      <div className="seat-wrapper absolute inset-0 pointer-events-none">
        {allSeats.map((assignment) => {
          const position = seatPositions[assignment.seat_number - 1] || { x: 0, y: 0 }
          return (
            <div
              key={assignment.id || `seat-${table.id}-${assignment.seat_number}`}
              style={{
                position: 'absolute',
                left: `${position.x}px`,
                top: `${position.y}px`,
                pointerEvents: 'auto',
                zIndex: assignment.guest_id ? 5 : 4,
              }}
            >
              <SeatComponent
                assignment={assignment}
                tableId={table.id}
                onSeat={picked ? () => onSeat(assignment.seat_number) : null}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Seat Component (Drop Target)
function SeatComponent({ assignment, tableId, onSeat }) {
  // Always make it droppable
  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: `seat-${tableId}-${assignment.seat_number}`,
    data: {
      type: 'seat',
      tableId: tableId,
      seatNumber: assignment.seat_number,
      assignmentId: assignment.id,
      guestId: assignment.guest_id,
      attendeeName: assignment.attendee_name,
      displayName: assignment.display_name
    }
  })

  // Only make it draggable if it has a guest
  const { attributes, listeners, setNodeRef: setDraggableRef, transform, isDragging } = useDraggable({
    id: `seat-${tableId}-${assignment.seat_number}`,
    data: {
      type: 'seat',
      tableId: tableId,
      seatNumber: assignment.seat_number,
      assignmentId: assignment.id,
      guestId: assignment.guest_id,
      attendeeName: assignment.attendee_name,
      displayName: assignment.display_name
    },
    disabled: !assignment.guest_id
  })

  // Combine refs properly - ALWAYS set droppable ref, conditionally set draggable
  const combinedRef = React.useCallback((node) => {
    if (node) {
      setDroppableRef(node)
      if (assignment.guest_id) {
        setDraggableRef(node)
      } else {
        // For empty seats, ensure draggable ref is cleared
        setDraggableRef(null)
      }
    }
  }, [setDroppableRef, setDraggableRef, assignment.guest_id])

  const style = {
    transform: CSS.Transform.toString(transform),
    transition: transform ? 'none' : undefined,
  }

  return (
    <div
      ref={combinedRef}
      style={style}
      {...(assignment.guest_id ? listeners : {})}
      {...(assignment.guest_id ? attributes : {})}
      onClick={(e) => {
        e.stopPropagation()
        onSeat?.()
      }}
      className={`w-[60px] h-[60px] overflow-hidden rounded border-2 flex flex-col items-center justify-center text-xs font-medium transition-all ${
        assignment.guest_id
          ? isOver
            ? 'bg-green-200 border-green-500 shadow-lg scale-105'
            : isDragging
            ? 'bg-green-100 border-green-400 opacity-50'
            : 'bg-green-100 border-green-400 text-green-800 cursor-move hover:bg-green-200'
          : isOver
          ? 'bg-blue-200 border-blue-500 shadow-lg scale-105 z-50'
          : `bg-gray-50 text-gray-700 ${onSeat ? 'border-green-600 cursor-pointer' : 'border-gray-300'}`
      }`}
      data-seat-id={`seat-${tableId}-${assignment.seat_number}`}
      data-seat-number={assignment.seat_number}
      data-table-id={tableId}
    >
      {assignment.guest_id ? (
        <div className="text-center px-1">
          <div className="font-bold text-[11px] leading-tight break-words">
            {assignment.display_name || 'Guest'}
          </div>
        </div>
      ) : (
        <span className="text-gray-400">{assignment.seat_number}</span>
      )}
    </div>
  )
}

// Unassigned Guests Drop Zone Component
function UnassignedGuestsDropZone({ guests, errored, picked, onPick }) {
  const { setNodeRef, isOver } = useDroppable({
    id: 'unassigned-guests',
    data: { type: 'unassigned' }
  })

  return (
    <div className="lg:col-span-1">
      <div className="bg-white rounded-lg shadow p-4 sticky top-6">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <Users className="w-5 h-5" />
          People without a seat ({guests?.length || 0})
        </h3>
        <div 
          ref={setNodeRef}
          className={`space-y-2 max-h-60 lg:max-h-[calc(100vh-200px)] overflow-y-auto min-h-[100px] p-2 border-2 border-dashed rounded transition-colors ${
            isOver ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
          }`}
        >
          {guests?.map((guest) => (
            <GuestCard
              key={guest.id}
              guest={guest}
              picked={picked?.memberId === guest.id}
              onPick={onPick}
            />
          ))}
          {errored && (
            <p className="text-sm text-gray-500 text-center py-4">The list could not be loaded. Please reload the page.</p>
          )}
          {!errored && (!guests || guests.length === 0) && (
            <p className="text-sm text-gray-500 text-center py-4">Everyone has a seat. Drag someone here to free theirs.</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default SeatingChartPage
