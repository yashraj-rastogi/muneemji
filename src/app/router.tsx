import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
const Book = lazy(() => import("../screens/Book"));
const Home = lazy(() => import('../screens/Home').then(module => ({default:module.Home})));
const RecordSale = lazy(() => import('../screens/RecordSale').then(module => ({default:module.RecordSale})));
const ManageStock = lazy(() => import('../screens/ManageStock').then(module => ({default:module.ManageStock})));
const ProductDetails = lazy(() => import('../screens/ProductDetails').then(module => ({default:module.ProductDetails})));
const AddProduct = lazy(() => import('../screens/AddProduct').then(module => ({default:module.AddProduct})));
const Lists = lazy(() => import('../screens/Lists').then(module => ({default:module.Lists})));
const Settings = lazy(() => import('../screens/Settings').then(module => ({default:module.Settings})));
const Welcome = lazy(() => import('../screens/Welcome').then(module => ({default:module.Welcome})));
const ShopType = lazy(() => import('../screens/ShopType').then(module => ({default:module.ShopType})));
const PickItems = lazy(() => import('../screens/PickItems').then(module => ({default:module.PickItems})));
const ShelfWalk = lazy(() => import('../screens/ShelfWalk').then(module => ({default:module.ShelfWalk})));
const Suppliers = lazy(() => import('../screens/Suppliers').then(module => ({default:module.Suppliers})));
const SnapToStock = lazy(() => import('../screens/SnapToStock').then(module => ({default:module.SnapToStock})));
const ScanBarcode = lazy(() => import('../screens/ScanBarcode').then(module => ({default:module.ScanBarcode})));

export const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/book', element: <Book /> },
  { path: '/sale', element: <RecordSale /> },
  { path: '/stock', element: <ManageStock /> },
  { path: '/stock/new', element: <AddProduct /> },
  { path: '/stock/:id', element: <ProductDetails /> },
  { path: '/snap', element: <SnapToStock /> },
  { path: '/scan', element: <ScanBarcode /> },
  { path: '/lists', element: <Lists /> },
  { path: '/more', element: <Settings /> },
  { path: '/settings/suppliers', element: <Suppliers /> },
  { path: '/welcome', element: <Welcome /> },
  { path: '/setup/type', element: <ShopType /> },
  { path: '/setup/pick', element: <PickItems /> },
  { path: '/setup/walk', element: <ShelfWalk /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);
