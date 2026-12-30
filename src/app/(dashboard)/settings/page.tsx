
"use client";

import React, { useEffect, useState } from 'react';
import { OrderPush } from '@/components/order-push';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import { useTheme } from '@/components/theme-provider';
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
import { Moon, Sun, Monitor, Palette, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const businessConfigSchema = z.object({
  businessName: z.string().min(1, 'Business name is required.'),
  contactEmail: z.string().email('Invalid email address.'),
  gstRate: z.coerce.number().min(0, 'GST rate cannot be negative.').max(100, 'GST rate cannot exceed 100.'),
});

const platformsSchema = z.object({
  meesho: z.object({ commission: z.coerce.number(), fixedFee: z.coerce.number(), collectionFee: z.coerce.number(), shippingFee: z.coerce.number() }),
  flipkart: z.object({ commission: z.coerce.number(), fixedFee: z.coerce.number(), collectionFee: z.coerce.number(), shippingFee: z.coerce.number() }),
  amazon: z.object({ commission: z.coerce.number(), fixedFee: z.coerce.number(), collectionFee: z.coerce.number(), shippingFee: z.coerce.number() }),
  myntra: z.object({ commission: z.coerce.number(), fixedFee: z.coerce.number(), collectionFee: z.coerce.number(), shippingFee: z.coerce.number() }).optional(),
});

const profitRulesSchema = z.object({
  defaultMargin: z.coerce.number().min(0),
  packingCost: z.coerce.number().min(0),
  promoAdsCost: z.coerce.number().min(0),
});

const returnRulesSchema = z.object({
  restockableFixedLoss: z.coerce.number().min(0, 'Loss amount must be non-negative.'),
});

const inventorySchema = z.object({
  defaultLowStockThreshold: z.coerce.number().min(0, 'Threshold must be non-negative.'),
});

const preferencesSchema = z.object({
  theme: z.enum(['classic', 'blue', 'light', 'dark', 'system']),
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
        myntra: { commission: 0, fixedFee: 0, collectionFee: 0, shippingFee: 0 },
    },
    profit_rules: { defaultMargin: 50, packingCost: 15, promoAdsCost: 20 },
    return_rules: { restockableFixedLoss: 45 },
    inventory_settings: { defaultLowStockThreshold: 10 },
    preferences: { theme: 'classic', notifications: true },
    sidebar_config: navItems.reduce((acc, item) => ({ ...acc, [item.href]: true }), {}),
};

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const { setTheme } = useTheme();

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
        
        if (setting_key === 'preferences' && setting_value.theme) {
          setTheme(setting_value.theme);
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
      <Tabs defaultValue="business_config" className="w-full">
        <TabsList className="mb-2 flex h-auto w-full max-w-full flex-nowrap justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsTrigger value="business_config" className="shrink-0 px-4 py-2 text-xs font-semibold sm:text-sm">Business</TabsTrigger>
          <TabsTrigger value="channels" className="shrink-0 px-4 py-2 text-xs font-semibold sm:text-sm">Channels</TabsTrigger>
          <TabsTrigger value="finance_rules" className="shrink-0 px-4 py-2 text-xs font-semibold sm:text-sm">Finance Rules</TabsTrigger>
          <TabsTrigger value="inventory_settings" className="shrink-0 px-4 py-2 text-xs font-semibold sm:text-sm">Inventory</TabsTrigger>
          <TabsTrigger value="preferences" className="shrink-0 px-4 py-2 text-xs font-semibold sm:text-sm">Preferences</TabsTrigger>
          <TabsTrigger value="reports" className="shrink-0 px-4 py-2 text-xs font-semibold sm:text-sm">Reports</TabsTrigger>
        </TabsList>
        
        <TabsContent value="business_config">
          <SettingsForm
            title="Business Config"
            description="Manage core business information."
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
 
        <TabsContent value="channels" className="space-y-6">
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

        <TabsContent value="finance_rules" className="space-y-6">
            <SettingsForm
                title="Platform Charges"
                description="Reference rates for each sales channel. Not used in automatic calculations yet."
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
                                <FormControl><Input type="number" {...field} /></FormControl>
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
                                <FormControl><Input type="number" {...field} /></FormControl>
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
                                <FormControl><Input type="number" {...field} /></FormControl>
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
                                <FormControl><Input type="number" {...field} /></FormControl>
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
            description="Set default costs applied to products."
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
                       <FormDescription>Default promotional cost allocation.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
          />

          <SettingsForm
            title="Return Rules"
            description="Define how financial losses from returns are calculated."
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

        <TabsContent value="inventory_settings">
            <SettingsForm
                title="Inventory Settings"
                description="Configure default inventory management rules."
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
                            Products will be marked as "Low Stock" when their quantity falls to or below this number.
                        </FormDescription>
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                </>
                )}
            />
        </TabsContent>

        <TabsContent value="preferences" className="space-y-6">
          <OrderPush />
            <SettingsForm
                title="Appearance & Theme"
                description="Choose your preferred workspace theme. Your choice is saved per session and persisted to your account."
                settingKey="preferences"
                initialData={settings.preferences!}
                schema={preferencesSchema}
                onSave={handleSave}
                render={({ form }) => (
                <div className="space-y-8">
                    <FormField
                        control={form.control}
                        name="theme"
                        render={({ field }) => (
                            <FormItem className="space-y-4">
                            <div>
                              <FormLabel className="font-bold text-sm uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                                <Palette className="h-4 w-4 text-primary" />
                                Select Workspace Theme
                              </FormLabel>
                              <FormDescription className="text-xs text-muted-foreground mt-1">
                                Choose between the Classic Theme and the Dark Glass Theme.
                              </FormDescription>
                            </div>
                            <FormControl>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                                  {/* Classic Theme Card */}
                                  <div
                                    onClick={() => {
                                      field.onChange('classic');
                                      setTheme('classic');
                                    }}
                                    className={cn(
                                      "group relative cursor-pointer rounded-[1.5rem] border-2 bg-card p-5 transition-all duration-200 overflow-hidden",
                                      field.value === 'classic'
                                      ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                                      : "border-border/60 hover:border-border hover:bg-muted/30"
                                    )}
                                  >
                                    <div className="flex items-start justify-between mb-4">
                                      <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                          <h4 className="font-bold text-base text-foreground">Classic Theme</h4>
                                          <span className="text-[10px] uppercase font-bold tracking-widest px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                                            Default
                                          </span>
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                          Light Rehanza workspace — white cards, black pills and forest-green accents.
                                        </p>
                                      </div>
                                      <div className={cn(
                                        "h-6 w-6 rounded-full flex items-center justify-center transition-all",
                                        field.value === 'classic'
                                        ? "bg-primary text-white"
                                        : "border border-border text-transparent"
                                      )}>
                                        <Check className="h-3.5 w-3.5" />
                                      </div>
                                    </div>

                                    {/* Mini Visual Preview of Classic Theme */}
                                    <div className="rounded-2xl border border-border bg-[#f4f4f5] p-3">
                                      <div className="flex items-center gap-2 mb-2 pb-2 border-b border-zinc-800">
                                        <div className="h-2 w-2 rounded-full bg-red-400/80" />
                                        <div className="h-2 w-2 rounded-full bg-yellow-400/80" />
                                        <div className="h-2 w-2 rounded-full bg-emerald-400/80" />
                                        <span className="text-[10px] text-zinc-500 ml-auto font-mono">Classic</span>
                                      </div>
                                      <div className="flex gap-2">
                                        <div className="w-1/4 h-16 rounded-xl bg-white border border-zinc-200 p-1.5 flex flex-col gap-1">
                                          <div className="h-2 w-full bg-zinc-900 rounded-full" />
                                          <div className="h-1.5 w-3/4 bg-zinc-200 rounded-full" />
                                          <div className="h-1.5 w-2/3 bg-zinc-200 rounded-full" />
                                        </div>
                                        <div className="flex-1 grid grid-cols-2 gap-1.5">
                                          <div className="h-7 rounded-xl bg-zinc-900 p-1.5">
                                            <div className="h-1.5 w-8 bg-white/50 rounded-full mb-1" />
                                            <div className="h-2 w-12 bg-white rounded-full" />
                                          </div>
                                          <div className="h-7 rounded-xl bg-[#002c14] p-1.5">
                                            <div className="h-1.5 w-8 bg-white/50 rounded-full mb-1" />
                                            <div className="h-2 w-12 bg-white rounded-full" />
                                          </div>
                                          <div className="col-span-2 h-7 rounded-xl bg-white border border-zinc-200" />
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Dark Glass Theme Card */}
                                  <div
                                    onClick={() => {
                                      field.onChange('dark');
                                      setTheme('dark');
                                    }}
                                    className={cn(
                                      "group relative cursor-pointer rounded-[1.5rem] border-2 bg-card p-5 transition-all duration-200 overflow-hidden",
                                      field.value === 'dark'
                                      ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                                      : "border-border/60 hover:border-border hover:bg-muted/30"
                                    )}
                                  >
                                    <div className="flex items-start justify-between mb-4">
                                      <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                          <h4 className="font-bold text-base text-foreground">Dark Glass</h4>
                                          <span className="text-[10px] uppercase font-bold tracking-widest px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                                            Glass
                                          </span>
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                          Dark workspace with black cards and forest-green accents.
                                        </p>
                                      </div>
                                      <div className={cn(
                                        "h-6 w-6 rounded-full flex items-center justify-center transition-all",
                                        field.value === 'dark'
                                        ? "bg-primary text-white"
                                        : "border border-border text-transparent"
                                      )}>
                                        <Check className="h-3.5 w-3.5" />
                                      </div>
                                    </div>

                                    {/* Mini Visual Preview of Dark Glass Theme */}
                                    <div className="rounded-2xl border border-zinc-800 bg-[#111111] p-3">
                                      <div className="flex items-center gap-2 mb-2 pb-2 border-b border-zinc-800">
                                        <div className="h-2 w-2 rounded-full bg-red-400/80" />
                                        <div className="h-2 w-2 rounded-full bg-yellow-400/80" />
                                        <div className="h-2 w-2 rounded-full bg-emerald-400/80" />
                                        <span className="text-[10px] text-muted-foreground ml-auto font-mono">Dark Glass</span>
                                      </div>
                                      <div className="flex gap-2">
                                        <div className="w-1/4 h-16 rounded-xl bg-zinc-900 border border-zinc-800 p-1.5 flex flex-col gap-1">
                                          <div className="h-2 w-full bg-[#002c14] rounded-full" />
                                          <div className="h-1.5 w-3/4 bg-zinc-700 rounded-full" />
                                          <div className="h-1.5 w-2/3 bg-zinc-700 rounded-full" />
                                        </div>
                                        <div className="flex-1 grid grid-cols-2 gap-1.5">
                                          <div className="h-7 rounded-xl bg-zinc-900 border border-zinc-800 p-1.5">
                                            <div className="h-1.5 w-8 bg-emerald-400/70 rounded-full mb-1" />
                                            <div className="h-2 w-12 bg-white/70 rounded-full" />
                                          </div>
                                          <div className="h-7 rounded-xl bg-zinc-900 border border-zinc-800 p-1.5">
                                            <div className="h-1.5 w-8 bg-[#002c14] rounded-full mb-1" />
                                            <div className="h-2 w-12 bg-white/70 rounded-full" />
                                          </div>
                                          <div className="col-span-2 h-7 rounded-xl bg-zinc-900 border border-zinc-800" />
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                            </FormControl>
                            <FormDescription className="text-xs">
                                Clicking a theme updates your view instantly. Click &quot;Save Changes&quot; to remember your choice across devices.
                            </FormDescription>
                            <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="notifications"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center justify-between gap-4 rounded-[1.5rem] border border-border p-5 bg-muted/50">
                                <div className="space-y-0.5 min-w-0">
                                    <FormLabel className="text-sm font-bold">In-App Notifications</FormLabel>
                                    <FormDescription className="text-xs">Receive toast alerts for critical system events.</FormDescription>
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

              <TabsContent value="reports"><ReportsTab /></TabsContent>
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
