
"use client";

import { FilterSelect } from "@/components/ui/filter-select";

import React, { useEffect, useState } from 'react';
import { OrderPush } from '@/components/order-push';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from '@/components/ui/card';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { apiFetch } from '@/lib/apiFetch';
import { navItems } from '@/app/(dashboard)/_components/top-nav';
import { ReportsTab } from './_components/reports-tab';
import { MeeshoCleanupButton } from './_components/meesho-cleanup-button';
import { Palette, Check } from 'lucide-react';

const businessConfigSchema = z.object({
  businessName: z.string().min(1, 'Business name is required.'),
  contactEmail: z.string().email('Invalid email address.'),
  gstRate: z.coerce.number().min(0, 'GST rate cannot be negative.').max(100, 'GST rate cannot exceed 100.'),
});

// QA-18: a blank charge means "not configured" (null) — it must never be
// saved or read as a real ₹0 fee. Percentages 0–100, flat fees 0–100000.
const percentCharge = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().min(0, 'Cannot be negative.').max(100, 'Cannot exceed 100%.').nullable()
);
const flatCharge = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().min(0, 'Cannot be negative.').max(100000, 'Value looks too large.').nullable()
);
const platformChargesSchema = z.object({
  commission: percentCharge, fixedFee: flatCharge, collectionFee: percentCharge, shippingFee: flatCharge,
});
const platformsSchema = z.object({
  meesho: platformChargesSchema,
  flipkart: platformChargesSchema,
  amazon: platformChargesSchema,
  myntra: platformChargesSchema.optional(),
});

const profitRulesSchema = z.object({
  defaultMargin: z.coerce.number().min(0).max(100000),
  packingCost: z.coerce.number().min(0).max(100000),
  promoAdsCost: z.coerce.number().min(0).max(100000),
});

const returnRulesSchema = z.object({
  restockableFixedLoss: z.coerce.number().min(0, 'Loss amount must be non-negative.'),
});

const inventorySchema = z.object({
  defaultLowStockThreshold: z.coerce.number().min(0, 'Threshold must be non-negative.'),
});

const preferencesSchema = z.object({
  theme: z.literal('classic'),
  notifications: z.boolean(),
});

const sidebarConfigSchema = z.record(z.string(), z.boolean());

type Settings = {
  business_config?: z.infer<typeof businessConfigSchema>;
  platform_charges?: z.infer<typeof platformsSchema>;
  profit_rules?: z.infer<typeof profitRulesSchema>;
  return_rules?: z.infer<typeof returnRulesSchema>;
  inventory_settings?: z.infer<typeof inventorySchema>;
  preferences?: z.infer<typeof preferencesSchema>;
  sidebar_config?: z.infer<typeof sidebarConfigSchema>;
};

const DEFAULT_SETTINGS: Settings = {
    business_config: { businessName: 'Rehanza Hub', contactEmail: 'admin@rehanza.com', gstRate: 18 },
    platform_charges: {
        meesho: { commission: 15, fixedFee: 10, collectionFee: 2.5, shippingFee: 0 },
        flipkart: { commission: 18, fixedFee: 15, collectionFee: 3, shippingFee: 0 },
        amazon: { commission: 20, fixedFee: 20, collectionFee: 3.5, shippingFee: 80 },
        myntra: { commission: null, fixedFee: null, collectionFee: null, shippingFee: null },
    },
    profit_rules: { defaultMargin: 50, packingCost: 15, promoAdsCost: 20 },
    return_rules: { restockableFixedLoss: 45 },
    inventory_settings: { defaultLowStockThreshold: 10 },
    preferences: { theme: 'classic', notifications: true },
    sidebar_config: navItems.reduce((acc, item) => ({ ...acc, [item.href]: true }), {}),
};

export default function SettingsPage() {
  const [section, setSection] = useState("business_config");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    async function fetchSettings() {
      setLoading(true);
      try {
        const res = await apiFetch('/api/settings');
        if (!res.ok) throw new Error('Failed to fetch settings');
        const loadedSettings = await res.json();
        
        const mergedSettings = {
          ...DEFAULT_SETTINGS,
          ...loadedSettings,
          platform_charges: {
            ...DEFAULT_SETTINGS.platform_charges,
            ...(loadedSettings.platform_charges || {}),
          },
          preferences: { ...DEFAULT_SETTINGS.preferences, ...(loadedSettings.preferences || {}), theme: 'classic' as const },
          sidebar_config: {
            ...DEFAULT_SETTINGS.sidebar_config,
            ...(loadedSettings.sidebar_config || {}),
          },
        };
        setSettings(mergedSettings);

      } catch (error: any) {
         toast({
          variant: 'destructive',
          title: 'Error fetching settings',
          description: error.message,
        });
        setSettings(DEFAULT_SETTINGS);
      } finally {
        setLoading(false);
      }
    }

    fetchSettings();
  }, [toast]);

  const handleSave = async (setting_key: keyof Settings, setting_value: any) => {
    try {
        const res = await apiFetch('/api/settings', {
            method: 'POST',
            body: JSON.stringify({ key: setting_key, value: setting_value }),
        });
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.message);
        }
        
        toast({
            title: 'Settings Saved',
            description: `Your changes to ${setting_key.replace(/_/g, ' ')} have been saved.`,
        });
        setSettings(prev => prev ? ({ ...prev, [setting_key]: setting_value }) : null);
        
        if (setting_key === 'sidebar_config') {
          window.dispatchEvent(new Event('sidebar-config-updated'));
        }
        
        return true;
    } catch (error: any) {
        toast({
            variant: 'destructive',
            title: `Failed to save ${setting_key.replace(/_/g, ' ')}`,
            description: error.message,
        });
        return false;
    }
  };

  if (loading || !settings) {
    return (
      <div className="space-y-6 p-4 sm:p-6">
        <Skeleton className="h-10 w-1/4" />
        <Skeleton className="h-12 w-full" />
        <Card>
          <CardHeader><Skeleton className="h-8 w-1/3" /></CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
          <CardFooter><Skeleton className="h-10 w-24 ml-auto" /></CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">App Settings</h1>
              </div>
      <Tabs value={section} onValueChange={setSection} className="w-full">
        <FilterSelect label="Settings section" value={section} onChange={setSection} className="mb-2 sm:max-w-xs"
          options={[{value:'business_config',label:'Business'},{value:'channels',label:'Channels'},{value:'finance_rules',label:'Finance Rules'},{value:'inventory_settings',label:'Inventory'},{value:'preferences',label:'Preferences'},{value:'reports',label:'Reports'}]} />
        
        <TabsContent value="business_config" role="region" aria-labelledby={undefined} aria-label="Business Config">
          <SettingsForm
            title="Business Config"
            description="GST rate is used as reconciliation fallback. Business name and email appear on reports."
            settingKey="business_config"
            initialData={settings.business_config!}
            schema={businessConfigSchema}
            onSave={handleSave}
            render={({ form }) => (
              <>
                <FormField
                  control={form.control}
                  name="businessName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Business Name</FormLabel>
                      <FormControl><Input {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="contactEmail"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Contact Email</FormLabel>
                      <FormControl><Input type="email" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="gstRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>GST Rate (%)</FormLabel>
                      <FormControl><Input type="number" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
          />
        </TabsContent>
 
        <TabsContent value="channels" role="region" aria-labelledby={undefined} aria-label="Channels" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              { platform: 'Meesho', accounts: 'Rehanza Shop · Rehanza Lifestyle' },
              { platform: 'Flipkart', accounts: 'Rehanza Shop (Flipkart1) · Rehanza Lifestyle (Flipkart2)' },
              { platform: 'Amazon', accounts: 'Rehanza Shop (Amazon-Rehanza1) · Rehanza Lifestyle' },
              { platform: 'Myntra', accounts: 'Rehanza Shop' },
              { platform: 'Website', accounts: 'rehanza.in' },
            ].map((channel) => (
              <Card key={channel.platform} className="bg-muted/50 shadow-none">
                <CardHeader className="p-5 pb-2">
                  <CardTitle className="text-base font-semibold">{channel.platform}</CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-0">
                  <p className="text-sm text-muted-foreground">{channel.accounts}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Listings appear on the Products page by platform and account. Orders are checked daily at 12:30 PM.
          </p>
        </TabsContent>

        <TabsContent value="finance_rules" role="region" aria-labelledby={undefined} aria-label="Finance Rules" className="space-y-6">
            <SettingsForm
                title="Platform Charges"
                description="Platform reference rates for pricing estimates only. Actual fees are SKU/order specific and come from settlement. Leave a field blank if it is not configured — blank is not ₹0."
                settingKey="platform_charges"
                initialData={settings.platform_charges!}
                schema={platformsSchema}
                onSave={handleSave}
                render={({ form }) => (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {(['flipkart', 'amazon', 'meesho', 'myntra'] as const).map(platform => (
                    <Card key={platform} className="bg-muted/50 shadow-none">
                        <CardHeader className="p-5 pb-2"><CardTitle className="text-base font-semibold capitalize">{platform}</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                        <FormField
                            control={form.control}
                            name={`${platform}.commission`}
                            render={({ field }) => (
                            <FormItem>
                                <FormLabel>Commission (%)</FormLabel>
                                <FormControl><Input type="number" min="0" placeholder="Not configured" {...field} value={field.value ?? ''} /></FormControl>
                                <FormMessage />
                            </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name={`${platform}.fixedFee`}
                            render={({ field }) => (
                            <FormItem>
                                <FormLabel>Fixed Fee (₹)</FormLabel>
                                <FormControl><Input type="number" min="0" placeholder="Not configured" {...field} value={field.value ?? ''} /></FormControl>
                                <FormMessage />
                            </FormItem>
                            )}
                        />
                         <FormField
                            control={form.control}
                            name={`${platform}.collectionFee`}
                            render={({ field }) => (
                            <FormItem>
                                <FormLabel>Collection Fee (%)</FormLabel>
                                <FormControl><Input type="number" min="0" placeholder="Not configured" {...field} value={field.value ?? ''} /></FormControl>
                                <FormMessage />
                            </FormItem>
                            )}
                        />
                         <FormField
                            control={form.control}
                            name={`${platform}.shippingFee`}
                            render={({ field }) => (
                            <FormItem>
                                <FormLabel>Shipping Fee (₹)</FormLabel>
                                <FormControl><Input type="number" min="0" placeholder="Not configured" {...field} value={field.value ?? ''} /></FormControl>
                                <FormMessage />
                            </FormItem>
                            )}
                        />
                        </CardContent>
                    </Card>
                    ))}
                </div>
                )}
            />

          <SettingsForm
            title="Profit & Cost Rules"
            description="Default costs used in Pricing break-even and Analytics return loss. A product-level cost overrides these defaults."
            settingKey="profit_rules"
            initialData={settings.profit_rules!}
            schema={profitRulesSchema}
            onSave={handleSave}
            render={({ form }) => (
              <>
                <FormField
                  control={form.control}
                  name="defaultMargin"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Default Margin (₹)</FormLabel>
                      <FormControl><Input type="number" {...field} /></FormControl>
                       <FormDescription>This can be overridden per product.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                 <FormField
                  control={form.control}
                  name="packingCost"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Packing Cost (₹)</FormLabel>
                      <FormControl><Input type="number" {...field} /></FormControl>
                       <FormDescription>Cost for packaging materials.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                 <FormField
                  control={form.control}
                  name="promoAdsCost"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Promo & Ads Cost (₹)</FormLabel>
                      <FormControl><Input type="number" {...field} /></FormControl>
                       <FormDescription>Default ads cost per order (₹20 unless changed). No-ads variants exclude this.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
          />

          <SettingsForm
            title="Return Rules"
            description="Used in Pricing break-even and Analytics return loss."
            settingKey="return_rules"
            initialData={settings.return_rules!}
            schema={returnRulesSchema}
            onSave={handleSave}
            render={({ form }) => (
              <>
                <FormField
                  control={form.control}
                  name="restockableFixedLoss"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Restockable Return Fixed Loss (₹)</FormLabel>
                      <FormControl><Input type="number" {...field} /></FormControl>
                      <FormDescription>
                        The fixed cost incurred for a returned item that can be resold (e.g., shipping, reprocessing).
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                 <div className="rounded-2xl border border-border bg-muted/50 p-4">
                    <p className="font-semibold text-sm">Non-Restockable Returns</p>
                    <p className="text-sm text-muted-foreground mt-1">
                        For non-restockable returns, the loss is calculated dynamically as the full margin of the product. This is managed at the product level and is not configured here.
                    </p>
                 </div>
              </>
            )}
          />
        </TabsContent>

        <TabsContent value="inventory_settings" role="region" aria-labelledby={undefined} aria-label="Inventory Settings">
            <SettingsForm
                title="Inventory Settings"
                description="Used as low-stock level when a SKU has no reorder level set."
                settingKey="inventory_settings"
                initialData={settings.inventory_settings!}
                schema={inventorySchema}
                onSave={handleSave}
                render={({ form }) => (
                <>
                    <FormField
                    control={form.control}
                    name="defaultLowStockThreshold"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Default Low Stock Threshold</FormLabel>
                        <FormControl><Input type="number" {...field} /></FormControl>
                        <FormDescription>
                            SKUs without their own reorder level use this threshold for Low Stock.
                        </FormDescription>
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                </>
                )}
            />
        </TabsContent>

        <TabsContent value="preferences" role="region" aria-labelledby={undefined} aria-label="Preferences" className="space-y-6">
          <OrderPush />
            <SettingsForm
                title="Appearance & Notifications"
                description="Emerald Glow is your default workspace theme. Manage in-app notifications below."
                settingKey="preferences"
                initialData={settings.preferences!}
                schema={preferencesSchema}
                onSave={handleSave}
                render={({ form }) => (
                <div className="space-y-8">
                    <div className="flex items-center justify-between gap-3 rounded-[1.5rem] border border-primary/30 bg-primary/5 p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Palette className="h-5 w-5" /></div>
                        <div><h4 className="font-bold text-foreground">Emerald Glow</h4><p className="text-xs text-muted-foreground">Default workspace theme</p></div>
                      </div>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary"><Check className="h-4 w-4" /> Active</span>
                    </div>

                    <FormField
                        control={form.control}
                        name="notifications"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center justify-between gap-4 rounded-[1.5rem] border border-border p-5 bg-muted/50">
                                <div className="space-y-0.5 min-w-0">
                                    <FormLabel className="text-sm font-bold">In-App Notifications</FormLabel>
                                    <FormDescription className="text-xs">Controls the bell notifications (orders, payouts and tasks).</FormDescription>
                                </div>
                                <FormControl>
                                    <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    />
                                </FormControl>
                            </FormItem>
                        )}
                    />
                </div>
                )}
            />

          

          <SettingsForm
            title="Menu Management"
            description="Hide or show specific modules from the sidebar navigation."
            settingKey="sidebar_config"
            initialData={settings.sidebar_config!}
            schema={sidebarConfigSchema}
            onSave={handleSave}
            render={({ form }) => (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {navItems.map((item) => {
                  if (item.pinned) return null;
                  
                  return (
                    <FormField
                      key={item.href}
                      control={form.control}
                      name={item.href}
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 hover:bg-muted/50 transition-colors">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                              <item.icon className="h-4 w-4" />
                            </div>
                            <div className="space-y-0.5">
                              <FormLabel className="text-sm font-bold">{item.label}</FormLabel>
                              <p className="text-[10px] text-muted-foreground uppercase tracking-tight">{item.href}</p>
                            </div>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value !== false}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  );
                })}
              </div>
            )}
          />
        </TabsContent>

              <TabsContent value="reports" role="region" aria-labelledby={undefined} aria-label="Reports"><ReportsTab /></TabsContent>
      </Tabs>
      <MeeshoCleanupButton />
    </div>
  );
}

interface SettingsFormProps<T extends z.ZodType<any, any>> {
  title: string;
  description: string;
  settingKey: keyof Settings;
  initialData: z.infer<T>;
  schema: T;
  onSave: (key: keyof Settings, value: z.infer<T>) => Promise<boolean>;
  render: (props: { form: any }) => React.ReactNode;
}

function SettingsForm<T extends z.ZodType<any, any>>({
  title,
  description,
  settingKey,
  initialData,
  schema,
  onSave,
  render,
}: SettingsFormProps<T>) {
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<z.infer<T>>({
    resolver: zodResolver(schema),
    defaultValues: initialData,
  });

  useEffect(() => {
    form.reset(initialData);
  }, [initialData, form]);

  const handleSubmit = async (values: z.infer<T>) => {
    setIsSaving(true);
    const success = await onSave(settingKey, values);
    if (success) {
      form.reset(values);
    }
    setIsSaving(false);
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)}>
        <Card className="overflow-hidden">
          <CardHeader className="p-5 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-base font-semibold tracking-tight">{title}</CardTitle>
            <CardDescription className="text-sm">{description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 p-5 pt-4 sm:p-6 sm:pt-4">
            {render({ form })}
          </CardContent>
          <CardFooter className="border-t border-border bg-muted/30 px-5 py-4 sm:px-6">
            <Button type="submit" disabled={isSaving || !form.formState.isDirty} className="min-w-[140px] font-semibold">
              {isSaving ? 'Saving...' : 'Save Changes'}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </Form>
  );
}
