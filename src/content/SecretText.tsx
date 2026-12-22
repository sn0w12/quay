export function SecretText(props: { value: string; class?: string }) {
    return <span class={props.class} data-vw-text={props.value} />;
}
