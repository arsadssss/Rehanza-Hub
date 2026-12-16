"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"

import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Product } from "../page"
import { apiFetch } from "@/lib/apiFetch"

const formSchema = z.object({
  product_id: z.string().min(1, "Product is required"),
  color: z.string().optional(),
  size: z.string().optional(),
  stock: z.coerce.number().min(0, "Stock cannot be negative"),
})

type VariantFormValues = z.infer<typeof formSchema>

interface AddVariantModalProps {
  isOpen: boolean
  onClose: () => void
  onVariantAdded: () => void
}

export function AddVariantModal({ isOpen, onClose, onVariantAdded }: AddVariantModalProps) {
  const { toast } = useToast()
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [products, setProducts] = React.useState<Pick<Product, 'id' | 'sku'>[]>([])

  React.useEffect(() => {
    async function fetchProducts() {
      try {
          const res = await apiFetch('/api/products?type=list');
          if (!res.ok) throw new Error('Failed to fetch products');
          const data = await res.json();
          setProducts(data);
      } catch (error) {
          toast({ variant: 'destructive', title: 'Error', description: 'Could not load products for selection.'})
      }
    }
    if (isOpen) {
      fetchProducts();
    }
  }, [isOpen, toast]);

  const form = useForm<VariantFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      product_id: "",
      color: "",
      size: "",
      stock: 0,
    },
  })

  const handleClose = () => {
    form.reset()
    onClose()
  }

  async function onSubmit(values: VariantFormValues) {
    setIsSubmitting(true)
    try {
      const product = products.find(p => p.id === values.product_id);
      if (!product) {
        throw new Error("Selected product not found.");
      }

      const variantSku = [product.sku, values.color, values.size]
        .filter(Boolean)
        .join('-')
        .toUpperCase();
        
      const newVariantData = {
        ...values,
        variant_sku: variantSku,
      };

      const res = await apiFetch('/api/variants', {
          method: 'POST',
          body: JSON.stringify(newVariantData)
      });
      
      const resData = await res.json();

      if (!res.ok) {
        throw new Error(resData.message || "Failed to add variant.");
      }
      
      toast({
        title: "Success",
        description: "Product variant added successfully.",
      })
      onVariantAdded()
      handleClose()
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      })
    } finally {
        setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-[425px] bg-card text-foreground border-border rounded-[1.5rem] shadow-sm backdrop-blur-none">
        <DialogHeader>
          <DialogTitle>Add New Variant</DialogTitle>
          <DialogDescription>
            Enter the details for the new product variant.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="product_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Product</FormLabel>
                   <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                      <SelectTrigger className="rounded-full bg-card text-foreground border-border backdrop-blur-none">
                          <SelectValue placeholder="Select a SKU" />
                      </SelectTrigger>
                      </FormControl>
                      <SelectContent className="bg-card text-foreground border-border shadow-sm backdrop-blur-none">
                      {products.map(p => (
                          <SelectItem key={p.id} value={p.id} className="text-foreground focus:bg-muted focus:text-foreground">{p.sku}</SelectItem>
                      ))}
                      </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
             <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="color"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Color</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g., Blue" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="size"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Size</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g., L" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="stock"
              render={({ field }) => (
                  <FormItem>
                  <FormLabel>Stock</FormLabel>
                  <FormControl>
                      <Input type="number" {...field} />
                  </FormControl>
                  <FormMessage />
                  </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Save Variant'}
                </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
