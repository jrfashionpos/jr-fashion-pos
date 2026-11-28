BEGIN;

-- 1. Recalculate payment status safely
CREATE OR REPLACE FUNCTION public.sync_courier_order_payment_status(
    p_order_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_total NUMERIC;
    v_order_status TEXT;
    v_payment_method TEXT;
    v_delivery_method TEXT;
    v_current_payment_status TEXT;
    v_settled_gross NUMERIC := 0;
BEGIN
    SELECT
        total,
        status,
        payment_method,
        delivery_method,
        payment_status
    INTO
        v_order_total,
        v_order_status,
        v_payment_method,
        v_delivery_method,
        v_current_payment_status
    FROM public.online_orders
    WHERE id = p_order_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF v_payment_method IS DISTINCT FROM 'cod'
       OR v_delivery_method IS DISTINCT FROM 'courier' THEN
        RETURN;
    END IF;

    IF v_current_payment_status = 'refunded' THEN
        RETURN;
    END IF;

    SELECT COALESCE(SUM(gross_cod), 0)
    INTO v_settled_gross
    FROM public.courier_settlements
    WHERE order_id = p_order_id;

    -- Cancelled or returned order
    IF v_order_status IN ('cancelled', 'returned') THEN
        UPDATE public.online_orders
        SET payment_status = 'unpaid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'unpaid';

        RETURN;
    END IF;

    -- Only delivered orders can be paid by courier settlement
    IF v_order_status IS DISTINCT FROM 'delivered' THEN
        UPDATE public.online_orders
        SET payment_status = 'unpaid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'unpaid';

        RETURN;
    END IF;

    -- Full settlement
    IF v_order_total > 0
       AND v_settled_gross >= v_order_total THEN

        UPDATE public.online_orders
        SET payment_status = 'paid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'paid';

    -- Partial settlement
    ELSIF v_settled_gross > 0 THEN

        UPDATE public.online_orders
        SET payment_status = 'partial'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'partial';

    -- No settlement
    ELSE

        UPDATE public.online_orders
        SET payment_status = 'unpaid'
        WHERE id = p_order_id
          AND payment_status IS DISTINCT FROM 'unpaid';

    END IF;
END;
$$;


-- 2. Settlement trigger function
CREATE OR REPLACE FUNCTION public.trg_sync_courier_settlement_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM public.sync_courier_order_payment_status(OLD.order_id);
        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN

        IF OLD.order_id IS DISTINCT FROM NEW.order_id THEN
            PERFORM public.sync_courier_order_payment_status(OLD.order_id);
        END IF;

        PERFORM public.sync_courier_order_payment_status(NEW.order_id);
        RETURN NEW;

    ELSE
        PERFORM public.sync_courier_order_payment_status(NEW.order_id);
        RETURN NEW;
    END IF;
END;
$$;


-- 3. Settlement trigger
DROP TRIGGER IF EXISTS trg_courier_settlement_payment_sync
ON public.courier_settlements;

CREATE TRIGGER trg_courier_settlement_payment_sync
AFTER INSERT OR UPDATE OR DELETE
ON public.courier_settlements
FOR EACH ROW
EXECUTE FUNCTION public.trg_sync_courier_settlement_payment();


-- 4. Online order trigger function
CREATE OR REPLACE FUNCTION public.trg_sync_online_order_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.sync_courier_order_payment_status(NEW.id);
    RETURN NEW;
END;
$$;


-- 5. Order trigger
DROP TRIGGER IF EXISTS trg_online_order_courier_payment_sync
ON public.online_orders;

CREATE TRIGGER trg_online_order_courier_payment_sync
AFTER INSERT OR UPDATE OF
    status,
    total,
    payment_method,
    delivery_method
ON public.online_orders
FOR EACH ROW
EXECUTE FUNCTION public.trg_sync_online_order_payment();


-- 6. Backfill existing courier COD orders
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT id
        FROM public.online_orders
        WHERE payment_method = 'cod'
          AND delivery_method = 'courier'
    LOOP
        PERFORM public.sync_courier_order_payment_status(r.id);
    END LOOP;
END;
$$;

COMMIT;